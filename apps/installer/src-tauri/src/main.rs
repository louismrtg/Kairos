#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use flate2::read::GzDecoder;
use serde::Serialize;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

const EMBEDDED_APP_GZ: &[u8] = include_bytes!("../payload/kairos-desktop.exe.gz");
const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
const UNINSTALL_REG_KEY: &str =
    r"HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Kairos";
const RUN_REG_KEY: &str = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";

#[cfg(target_os = "windows")]
fn apply_no_window(cmd: &mut Command) -> &mut Command {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    cmd.creation_flags(CREATE_NO_WINDOW)
}

#[cfg(not(target_os = "windows"))]
fn apply_no_window(cmd: &mut Command) -> &mut Command {
    cmd
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct InstallerInfo {
    version: String,
    mode: String,
    install_dir: String,
    existing_installed: bool,
    existing_version: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ProgressEvent {
    step_index: usize,
    percent: u8,
    label: String,
    detail: String,
}

fn get_install_dir() -> PathBuf {
    if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
        return PathBuf::from(local_app_data).join("Kairos");
    }
    directories::BaseDirs::new()
        .map(|b| b.data_local_dir().join("Kairos"))
        .unwrap_or_else(|| std::env::temp_dir().join("Kairos"))
}

fn get_start_menu_shortcut() -> Option<PathBuf> {
    std::env::var("APPDATA").ok().map(|appdata| {
        PathBuf::from(appdata)
            .join("Microsoft")
            .join("Windows")
            .join("Start Menu")
            .join("Programs")
            .join("Kairos.lnk")
    })
}

fn get_desktop_shortcut() -> Option<PathBuf> {
    directories::UserDirs::new()
        .and_then(|u| u.desktop_dir().map(|d| d.join("Kairos.lnk")))
}

fn read_existing_version() -> Option<String> {
    let mut cmd = Command::new("reg.exe");
    cmd.args(["query", UNINSTALL_REG_KEY, "/v", "DisplayVersion"]);
    let output = apply_no_window(&mut cmd).output().ok()?;
    if !output.status.success() {
        return None;
    }
    let stdout = String::from_utf8_lossy(&output.stdout);
    for line in stdout.lines() {
        if line.contains("DisplayVersion") {
            if let Some(val) = line.split("REG_SZ").nth(1) {
                let trimmed = val.trim();
                if !trimmed.is_empty() {
                    return Some(trimmed.to_string());
                }
            }
        }
    }
    None
}

fn emit_progress(app: &AppHandle, step_index: usize, percent: u8, label: &str, detail: &str) {
    let _ = app.emit(
        "install-progress",
        ProgressEvent {
            step_index,
            percent,
            label: label.to_string(),
            detail: detail.to_string(),
        },
    );
}

fn terminate_running_kairos() {
    let mut cmd = Command::new("taskkill.exe");
    cmd.args(["/F", "/IM", "kairos-desktop.exe", "/T"]);
    let _ = apply_no_window(&mut cmd).output();
    std::thread::sleep(Duration::from_millis(700));
}

fn write_binary_with_retry(target: &Path, bytes: &[u8]) -> Result<(), String> {
    let mut last_err = String::new();
    for attempt in 0..8 {
        match std::fs::write(target, bytes) {
            Ok(()) => return Ok(()),
            Err(e) => {
                last_err = e.to_string();
                if attempt == 2 {
                    terminate_running_kairos();
                }
                std::thread::sleep(Duration::from_millis(350));
            }
        }
    }
    Err(format!(
        "Impossible d'écrire {} ({}). Ferme Kairos dans la barre système puis réessaie.",
        target.display(),
        last_err
    ))
}

fn reg_add_sz(key: &str, name: &str, value: &str) {
    let mut cmd = Command::new("reg.exe");
    cmd.args(["add", key, "/v", name, "/t", "REG_SZ", "/d", value, "/f"]);
    let _ = apply_no_window(&mut cmd).output();
}

fn reg_add_dword(key: &str, name: &str, value: u32) {
    let val_str = value.to_string();
    let mut cmd = Command::new("reg.exe");
    cmd.args([
        "add",
        key,
        "/v",
        name,
        "/t",
        "REG_DWORD",
        "/d",
        &val_str,
        "/f",
    ]);
    let _ = apply_no_window(&mut cmd).output();
}

fn create_shortcut(lnk_path: &Path, target_exe: &Path, working_dir: &Path) {
    let lnk = lnk_path.to_string_lossy().replace('\'', "''");
    let target = target_exe.to_string_lossy().replace('\'', "''");
    let work = working_dir.to_string_lossy().replace('\'', "''");
    let ps_script = format!(
        "$ws = New-Object -ComObject WScript.Shell; \
         $s = $ws.CreateShortcut('{lnk}'); \
         $s.TargetPath = '{target}'; \
         $s.WorkingDirectory = '{work}'; \
         $s.IconLocation = '{target},0'; \
         $s.Description = 'Kairos — Suivi du Temps Prépa'; \
         $s.Save()"
    );
    let mut cmd = Command::new("powershell.exe");
    cmd.args([
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        &ps_script,
    ]);
    let _ = apply_no_window(&mut cmd).output();
}

#[tauri::command]
fn get_installer_info() -> InstallerInfo {
    let install_dir = get_install_dir();
    let exe_path = install_dir.join("kairos-desktop.exe");
    let existing_installed = exe_path.exists();
    let existing_version = if existing_installed {
        read_existing_version()
    } else {
        None
    };
    let mode = if std::env::args().any(|a| a == "--uninstall") {
        "uninstall".to_string()
    } else {
        "install".to_string()
    };

    InstallerInfo {
        version: APP_VERSION.to_string(),
        mode,
        install_dir: install_dir.to_string_lossy().to_string(),
        existing_installed,
        existing_version,
    }
}

#[tauri::command]
async fn run_install(
    app: AppHandle,
    create_desktop_shortcut: bool,
    enable_autostart: bool,
) -> Result<String, String> {
    let app_handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<String, String> {
        let install_dir = get_install_dir();
        let target_exe = install_dir.join("kairos-desktop.exe");
        let uninstall_exe = install_dir.join("uninstall.exe");

        // Step 0: Close running tray instance
        emit_progress(
            &app_handle,
            0,
            14,
            "Préparation de l'environnement",
            "Fermeture propre de Kairos en arrière-plan…",
        );
        terminate_running_kairos();
        std::fs::create_dir_all(&install_dir)
            .map_err(|e| format!("Création du dossier impossible : {e}"))?;

        // Step 1: Decompress & write binary
        emit_progress(
            &app_handle,
            1,
            40,
            "Extraction de Kairos",
            &format!("Installation de Kairos v{APP_VERSION} dans LocalAppData…"),
        );
        let mut decoder = GzDecoder::new(EMBEDDED_APP_GZ);
        let mut exe_bytes = Vec::new();
        decoder
            .read_to_end(&mut exe_bytes)
            .map_err(|e| format!("Archive interne invalide : {e}"))?;

        if exe_bytes.len() < 100_000 || !exe_bytes.starts_with(b"MZ") {
            return Err("Payload binaire Kairos absent ou corrompu.".into());
        }

        write_binary_with_retry(&target_exe, &exe_bytes)?;
        let size_kb = (exe_bytes.len() / 1024) as u32;

        // Step 2: Register Windows Apps & Uninstall entry
        emit_progress(
            &app_handle,
            2,
            72,
            "Enregistrement Windows 11",
            "Configuration de l'éditeur et du désinstalleur…",
        );
        if let Ok(current_exe) = std::env::current_exe() {
            if current_exe != uninstall_exe {
                let _ = std::fs::copy(&current_exe, &uninstall_exe);
            }
        }

        let target_exe_str = target_exe.to_string_lossy().to_string();
        let install_dir_str = install_dir.to_string_lossy().to_string();
        let uninstall_cmd = format!("\"{}\" --uninstall", uninstall_exe.to_string_lossy());

        reg_add_sz(UNINSTALL_REG_KEY, "DisplayName", "Kairos");
        reg_add_sz(UNINSTALL_REG_KEY, "DisplayVersion", APP_VERSION);
        reg_add_sz(UNINSTALL_REG_KEY, "Publisher", "Louis Martignon");
        reg_add_sz(UNINSTALL_REG_KEY, "DisplayIcon", &target_exe_str);
        reg_add_sz(UNINSTALL_REG_KEY, "InstallLocation", &install_dir_str);
        reg_add_sz(UNINSTALL_REG_KEY, "UninstallString", &uninstall_cmd);
        reg_add_sz(UNINSTALL_REG_KEY, "URLInfoAbout", "https://kairos.lmrtg.eu.org");
        reg_add_dword(UNINSTALL_REG_KEY, "NoModify", 1);
        reg_add_dword(UNINSTALL_REG_KEY, "NoRepair", 1);
        reg_add_dword(UNINSTALL_REG_KEY, "EstimatedSize", size_kb);

        // Step 3: Shortcuts & Autostart
        emit_progress(
            &app_handle,
            3,
            92,
            "Raccourcis & démarrage",
            "Création des raccourcis Menu Démarrer et Bureau…",
        );
        if let Some(start_lnk) = get_start_menu_shortcut() {
            if let Some(parent) = start_lnk.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            create_shortcut(&start_lnk, &target_exe, &install_dir);
        }

        if let Some(desktop_lnk) = get_desktop_shortcut() {
            if create_desktop_shortcut {
                create_shortcut(&desktop_lnk, &target_exe, &install_dir);
            } else if desktop_lnk.exists() {
                let _ = std::fs::remove_file(&desktop_lnk);
            }
        }

        if enable_autostart {
            let run_val = format!("\"{target_exe_str}\" --minimized");
            reg_add_sz(RUN_REG_KEY, "Kairos", &run_val);
        } else {
            let mut cmd = Command::new("reg.exe");
            cmd.args(["delete", RUN_REG_KEY, "/v", "Kairos", "/f"]);
            let _ = apply_no_window(&mut cmd).output();
        }

        std::thread::sleep(Duration::from_millis(250));
        emit_progress(
            &app_handle,
            4,
            100,
            "Installation terminée",
            "Kairos est prêt à être lancé.",
        );

        Ok(install_dir_str)
    })
    .await
    .map_err(|e| format!("Erreur interne d'installation : {e}"))?
}

#[tauri::command]
async fn run_uninstall(app: AppHandle, remove_local_data: bool) -> Result<(), String> {
    let app_handle = app.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
        let install_dir = get_install_dir();
        emit_progress(
            &app_handle,
            0,
            25,
            "Fermeture de Kairos",
            "Arrêt du suivi en arrière-plan…",
        );
        terminate_running_kairos();

        emit_progress(
            &app_handle,
            1,
            60,
            "Suppression des fichiers",
            "Nettoyage des raccourcis et du registre…",
        );
        let _ = std::fs::remove_file(install_dir.join("kairos-desktop.exe"));
        if let Some(start_lnk) = get_start_menu_shortcut() {
            let _ = std::fs::remove_file(start_lnk);
        }
        if let Some(desktop_lnk) = get_desktop_shortcut() {
            let _ = std::fs::remove_file(desktop_lnk);
        }

        let mut del_uninst = Command::new("reg.exe");
        del_uninst.args(["delete", UNINSTALL_REG_KEY, "/f"]);
        let _ = apply_no_window(&mut del_uninst).output();

        let mut del_run = Command::new("reg.exe");
        del_run.args(["delete", RUN_REG_KEY, "/v", "Kairos", "/f"]);
        let _ = apply_no_window(&mut del_run).output();

        if remove_local_data {
            if let Some(dirs) = directories::BaseDirs::new() {
                let _ = std::fs::remove_dir_all(dirs.data_dir().join("Kairos"));
                let _ = std::fs::remove_dir_all(dirs.data_local_dir().join("app.kairos.desktop"));
            }
        }

        emit_progress(
            &app_handle,
            2,
            100,
            "Désinstallation terminée",
            "Kairos a été supprimé proprement.",
        );
        Ok(())
    })
    .await
    .map_err(|e| format!("Erreur désinstallation : {e}"))?
}

#[tauri::command]
fn launch_kairos_and_exit(app: AppHandle) -> Result<(), String> {
    let target_exe = get_install_dir().join("kairos-desktop.exe");
    Command::new(&target_exe)
        .spawn()
        .map_err(|e| format!("Impossible de lancer Kairos : {e}"))?;
    app.exit(0);
    Ok(())
}

#[tauri::command]
fn close_installer(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn minimize_installer(app: AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.minimize();
    }
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            get_installer_info,
            run_install,
            run_uninstall,
            launch_kairos_and_exit,
            close_installer,
            minimize_installer
        ])
        .run(tauri::generate_context!())
        .expect("error while running Kairos Windows installer");
}
