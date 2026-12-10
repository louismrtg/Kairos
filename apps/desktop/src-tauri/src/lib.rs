mod crypto;
mod recap;
mod storage;
mod sync;
mod tracker;

use serde::{Deserialize, Serialize};
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use std::time::Duration;
use storage::{DailyRecapConfig, LocalStore, NativeConfig};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, State, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_notification::NotificationExt;

const GITHUB_REPO: &str = "louismrtg/Kairos";

struct AppState {
    store: Arc<LocalStore>,
    paused: Arc<AtomicBool>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct TrackerStatusResponse {
    app_version: String,
    tracking_paused: bool,
    pending_local_sessions: i64,
    last_native_sync_at: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct UpdateCheckResponse {
    available: bool,
    current_version: String,
    latest_version: Option<String>,
    release_notes: Option<String>,
    download_url: Option<String>,
}

#[derive(Deserialize)]
struct GhRelease {
    tag_name: String,
    body: Option<String>,
    assets: Vec<GhAsset>,
}

#[derive(Deserialize)]
struct GhAsset {
    name: String,
    browser_download_url: String,
}

fn is_newer_version(latest: &str, current: &str) -> bool {
    let parse = |s: &str| -> Vec<u32> {
        s.trim_start_matches('v')
            .split('.')
            .map(|p| p.parse::<u32>().unwrap_or(0))
            .collect()
    };
    let l = parse(latest);
    let c = parse(current);
    let max_len = l.len().max(c.len());
    for i in 0..max_len {
        let lv = *l.get(i).unwrap_or(&0);
        let cv = *c.get(i).unwrap_or(&0);
        if lv != cv {
            return lv > cv;
        }
    }
    false
}

#[tauri::command]
fn save_native_config(state: State<'_, AppState>, config: NativeConfig) -> Result<(), String> {
    state.store.save_config(&config)
}

#[tauri::command]
fn clear_native_config(state: State<'_, AppState>) -> Result<(), String> {
    state.store.clear_config()
}

#[tauri::command]
fn get_tracker_status(state: State<'_, AppState>) -> TrackerStatusResponse {
    TrackerStatusResponse {
        app_version: env!("CARGO_PKG_VERSION").to_string(),
        tracking_paused: state.paused.load(Ordering::Relaxed),
        pending_local_sessions: state.store.count_pending(),
        last_native_sync_at: state.store.get_last_sync(),
    }
}

#[tauri::command]
async fn sync_now(app: AppHandle, state: State<'_, AppState>) -> Result<String, String> {
    sync::sync_pending_once(Some(&app), &state.store).await
}

#[tauri::command]
fn set_tracking_paused(state: State<'_, AppState>, paused: bool) {
    state.paused.store(paused, Ordering::Relaxed);
}

#[tauri::command]
fn configure_daily_recap(
    state: State<'_, AppState>,
    enabled: bool,
    time_hm: String,
) -> Result<(), String> {
    let prev = state.store.load_recap_config();
    state.store.save_recap_config(&DailyRecapConfig {
        enabled,
        time_hm,
        last_sent_date: prev.last_sent_date,
    })
}

#[tauri::command]
fn send_test_notification(app: AppHandle, title: String, body: String) -> Result<(), String> {
    app.notification()
        .builder()
        .title(&title)
        .body(&body)
        .show()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn save_export_file(filename: String, content: String) -> Result<String, String> {
    let safe_name: String = filename
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '.' || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let base_dir = directories::UserDirs::new()
        .and_then(|u| u.download_dir().map(|p| p.to_path_buf()))
        .unwrap_or_else(std::env::temp_dir);
    let kairos_dir = base_dir.join("Kairos");
    std::fs::create_dir_all(&kairos_dir).map_err(|e| format!("Création dossier échouée : {e}"))?;
    let target = kairos_dir.join(&safe_name);
    std::fs::write(&target, content.as_bytes())
        .map_err(|e| format!("Écriture fichier échouée : {e}"))?;
    Ok(format!("Enregistré dans {}", target.display()))
}

#[tauri::command]
async fn check_for_update() -> Result<UpdateCheckResponse, String> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let url = format!("https://api.github.com/repos/{GITHUB_REPO}/releases/latest");
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .user_agent("Kairos-Desktop-Updater")
        .build()
        .map_err(|e| e.to_string())?;

    let res = client
        .get(&url)
        .send()
        .await
        .map_err(|e| format!("Vérification mise à jour impossible : {e}"))?;

    if !res.status().is_success() {
        return Ok(UpdateCheckResponse {
            available: false,
            current_version: current,
            latest_version: None,
            release_notes: None,
            download_url: None,
        });
    }

    let release: GhRelease = res.json().await.map_err(|e| e.to_string())?;
    let latest = release.tag_name.trim_start_matches('v').to_string();
    let setup_asset = release
        .assets
        .iter()
        .find(|a| a.name.ends_with("-setup.exe"))
        .or_else(|| release.assets.iter().find(|a| a.name.ends_with(".msi")));

    let available = is_newer_version(&latest, &current) && setup_asset.is_some();

    Ok(UpdateCheckResponse {
        available,
        current_version: current,
        latest_version: Some(latest),
        release_notes: release.body,
        download_url: setup_asset.map(|a| a.browser_download_url.clone()),
    })
}

#[tauri::command]
async fn install_update(
    app: AppHandle,
    state: State<'_, AppState>,
    download_url: String,
) -> Result<(), String> {
    if !download_url.starts_with("https://github.com/") {
        return Err("URL de mise à jour invalide.".into());
    }

    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(120))
        .user_agent("Kairos-Desktop-Updater")
        .build()
        .map_err(|e| e.to_string())?;

    let res = client
        .get(&download_url)
        .send()
        .await
        .map_err(|e| format!("Téléchargement échoué : {e}"))?;

    if !res.status().is_success() {
        return Err(format!("Téléchargement refusé (HTTP {}).", res.status()));
    }

    let bytes = res
        .bytes()
        .await
        .map_err(|e| format!("Lecture du fichier échouée : {e}"))?;

    if bytes.len() < 500_000 || !bytes.starts_with(b"MZ") {
        return Err("L’installeur téléchargé semble incomplet ou corrompu.".into());
    }

    // Flush pending sessions before restarting into the installer
    let _ = sync::sync_pending_once(Some(&app), &state.store).await;

    let installer_path = std::env::temp_dir().join("Kairos-Setup-Update.exe");
    std::fs::write(&installer_path, &bytes)
        .map_err(|e| format!("Écriture installeur impossible : {e}"))?;

    // Delay launch by 2 seconds in a detached shell so kairos-desktop.exe & WebView2 exit cleanly first
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let path_str = installer_path.to_string_lossy().to_string();
        let cmdline = format!("/C timeout /t 2 /nobreak >NUL && start \"\" \"{path_str}\"");
        std::process::Command::new("cmd.exe")
            .raw_arg(cmdline)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| format!("Impossible de lancer l'installeur : {e}"))?;
    }

    #[cfg(not(target_os = "windows"))]
    {
        std::process::Command::new(&installer_path)
            .spawn()
            .map_err(|e| format!("Impossible de lancer l'installeur : {e}"))?;
    }

    app.exit(0);
    Ok(())
}

pub fn run() {
    let store = Arc::new(LocalStore::open().expect("Failed to initialize local SQLite store"));
    let paused = Arc::new(AtomicBool::new(false));

    let store_for_setup = Arc::clone(&store);
    let paused_for_setup = Arc::clone(&paused);

    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--minimized"]),
        ))
        .manage(AppState {
            store: Arc::clone(&store),
            paused: Arc::clone(&paused),
        })
        .setup(move |app| {
            let _ = app.autolaunch().enable();

            tracker::spawn_tracker(Arc::clone(&store_for_setup), Arc::clone(&paused_for_setup));
            sync::spawn_sync_loop(app.handle().clone(), Arc::clone(&store_for_setup));
            recap::spawn_daily_recap_scheduler(app.handle().clone(), Arc::clone(&store_for_setup));

            let open_item = MenuItem::with_id(app, "open", "Ouvrir Kairos", true, None::<&str>)?;
            let sync_item =
                MenuItem::with_id(app, "sync", "Synchroniser maintenant", true, None::<&str>)?;
            let pause_item = MenuItem::with_id(
                app,
                "toggle_pause",
                "Mettre en pause / Reprendre",
                true,
                None::<&str>,
            )?;
            let quit_item = MenuItem::with_id(app, "quit", "Quitter Kairos", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open_item, &sync_item, &pause_item, &quit_item])?;

            let store_menu = Arc::clone(&store_for_setup);
            let paused_menu = Arc::clone(&paused_for_setup);

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&menu)
                .tooltip("Kairos — Suivi du temps actif")
                .on_menu_event(move |app, event| match event.id.as_ref() {
                    "open" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                    "sync" => {
                        let s = Arc::clone(&store_menu);
                        let h = app.clone();
                        tauri::async_runtime::spawn(async move {
                            let _ = sync::sync_pending_once(Some(&h), &s).await;
                        });
                    }
                    "toggle_pause" => {
                        let was = paused_menu.load(Ordering::Relaxed);
                        paused_menu.store(!was, Ordering::Relaxed);
                    }
                    "quit" => {
                        let s = Arc::clone(&store_menu);
                        let handle = app.clone();
                        tauri::async_runtime::spawn(async move {
                            let _ = sync::sync_pending_once(Some(&handle), &s).await;
                            handle.exit(0);
                        });
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        if let Some(win) = tray.app_handle().get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _ = tray_builder.build(app)?;

            if std::env::args().any(|a| a == "--minimized") {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.hide();
                }
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let _ = window.hide();
                api.prevent_close();
            }
        })
        .invoke_handler(tauri::generate_handler![
            save_native_config,
            clear_native_config,
            get_tracker_status,
            sync_now,
            set_tracking_paused,
            configure_daily_recap,
            send_test_notification,
            save_export_file,
            check_for_update,
            install_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running Kairos desktop application");
}
