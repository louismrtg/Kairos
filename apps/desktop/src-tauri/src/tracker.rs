use crate::crypto::encrypt_json;
use crate::storage::{LocalStore, NativeConfig, QueuedSession};
use chrono::{DateTime, Utc};
use serde::Serialize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use std::time::Duration;
use uuid::Uuid;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ForegroundSample {
    pub app_id: String,
    pub app_name: String,
    pub window_title: Option<String>,
    pub is_afk: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct SessionPayloadPlaintext<'a> {
    app_id: &'a str,
    app_name: &'a str,
    window_title: Option<&'a str>,
    is_afk: bool,
}

struct ActiveSession {
    client_event_id: String,
    sample: ForegroundSample,
    started_at: DateTime<Utc>,
    last_seen: DateTime<Utc>,
}

/// Spawns the lightweight background Win32 foreground window tracker (polls every 1s).
pub fn spawn_tracker(store: Arc<LocalStore>, paused: Arc<AtomicBool>) {
    tauri::async_runtime::spawn(async move {
        let mut current: Option<ActiveSession> = None;
        let mut tick_count: u64 = 0;

        loop {
            tokio::time::sleep(Duration::from_secs(1)).await;
            tick_count += 1;

            if paused.load(Ordering::Relaxed) {
                if let Some(active) = current.take() {
                    if let Some(cfg) = store.load_config() {
                        flush_session(&store, &cfg, &active);
                    }
                }
                continue;
            }

            let Some(cfg) = store.load_config() else {
                continue;
            };

            let now = Utc::now();
            let Some(mut sample) = capture_foreground_sample(cfg.afk_threshold_sec) else {
                continue;
            };

            // Ignore configured system/noise apps locally
            if cfg
                .ignored_app_ids
                .iter()
                .any(|ignored| ignored.eq_ignore_ascii_case(&sample.app_id))
            {
                if let Some(active) = current.take() {
                    flush_session(&store, &cfg, &active);
                }
                continue;
            }

            // Apply local privacy masking BEFORE encryption
            sample.window_title =
                mask_private_title(sample.window_title, &cfg.mask_title_keywords);

            match current.as_mut() {
                Some(active) if active.sample == sample => {
                    active.last_seen = now;
                    // Checkpoint ongoing session every 30s so crashes/shutdown lose <30s
                    if tick_count % 30 == 0 {
                        flush_session(&store, &cfg, active);
                    }
                }
                Some(active) => {
                    active.last_seen = now;
                    flush_session(&store, &cfg, active);
                    current = Some(ActiveSession {
                        client_event_id: Uuid::new_v4().to_string(),
                        sample,
                        started_at: now,
                        last_seen: now,
                    });
                }
                None => {
                    current = Some(ActiveSession {
                        client_event_id: Uuid::new_v4().to_string(),
                        sample,
                        started_at: now,
                        last_seen: now,
                    });
                }
            }
        }
    });
}

fn flush_session(store: &LocalStore, cfg: &NativeConfig, active: &ActiveSession) {
    let duration_sec = (active.last_seen - active.started_at).num_seconds();
    if duration_sec < 2 || active.sample.is_afk {
        return;
    }

    let plain = SessionPayloadPlaintext {
        app_id: &active.sample.app_id,
        app_name: &active.sample.app_name,
        window_title: active.sample.window_title.as_deref(),
        is_afk: active.sample.is_afk,
    };

    let Ok(encrypted_payload) = encrypt_json(&plain, &cfg.master_key_base64) else {
        return;
    };

    let queued = QueuedSession {
        client_event_id: active.client_event_id.clone(),
        started_at: active.started_at.to_rfc3339(),
        ended_at: active.last_seen.to_rfc3339(),
        duration_sec,
        encrypted_payload,
    };

    let _ = store.upsert_session(&queued);
}

fn mask_private_title(title: Option<String>, keywords: &[String]) -> Option<String> {
    let t = title?;
    let lower = t.to_lowercase();
    for kw in keywords {
        let clean = kw.trim().to_lowercase();
        if !clean.is_empty() && lower.contains(&clean) {
            return Some("[Masqué — Mode Privé]".to_string());
        }
    }
    Some(t)
}

fn friendly_app_name(exe_name: &str) -> String {
    match exe_name.to_lowercase().as_str() {
        "chrome.exe" => "Google Chrome".into(),
        "msedge.exe" => "Microsoft Edge".into(),
        "firefox.exe" => "Mozilla Firefox".into(),
        "brave.exe" => "Brave".into(),
        "code.exe" => "VS Code".into(),
        "antigravity.exe" => "Antigravity".into(),
        "pycharm64.exe" => "PyCharm".into(),
        "notepad++.exe" => "Notepad++".into(),
        "githubdesktop.exe" => "GitHub Desktop".into(),
        "windowsterminal.exe" => "Windows Terminal".into(),
        "virtualbox.exe" | "virtualboxvm.exe" => "VirtualBox".into(),
        "wireshark.exe" => "Wireshark".into(),
        "pdfxedit.exe" => "PDF-XChange Editor".into(),
        "inventor.exe" => "Autodesk Inventor".into(),
        "anki.exe" => "Anki".into(),
        "notion.exe" => "Notion".into(),
        "obsidian.exe" => "Obsidian".into(),
        "winword.exe" => "Microsoft Word".into(),
        "excel.exe" => "Microsoft Excel".into(),
        "powerpnt.exe" => "PowerPoint".into(),
        "onenote.exe" => "OneNote".into(),
        "acrobat.exe" | "acrord32.exe" => "Adobe Acrobat".into(),
        "sumatrapdf.exe" => "SumatraPDF".into(),
        "bitwarden.exe" => "Bitwarden".into(),
        "sparkdesktop.exe" | "spark.exe" => "Spark Mail".into(),
        "olk.exe" | "outlook.exe" => "Outlook".into(),
        "kdrive.exe" | "kdrive_client.exe" => "kDrive".into(),
        "everything.exe" => "Everything".into(),
        "beeper.exe" => "Beeper".into(),
        "discord.exe" => "Discord".into(),
        "whatsapp.exe" => "WhatsApp".into(),
        "phoneexperiencehost.exe" => "Mobile connecté".into(),
        "chatgpt.exe" => "ChatGPT".into(),
        "spotify.exe" => "Spotify".into(),
        "vlc.exe" => "VLC".into(),
        "obs64.exe" => "OBS Studio".into(),
        "steam.exe" => "Steam".into(),
        "epicgameslauncher.exe" => "Epic Games".into(),
        "eurotrucks2.exe" => "Euro Truck Simulator 2".into(),
        "farmingsimulator2022game.exe" => "Farming Simulator 22".into(),
        "supermarket together.exe" => "Supermarket Together".into(),
        "legionspace.exe" => "Legion Space".into(),
        "upscayl.exe" => "Upscayl".into(),
        "explorer.exe" => "Explorateur Windows".into(),
        "kairos.exe" | "kairos-desktop.exe" => "Kairos".into(),
        _ => exe_name.trim_end_matches(".exe").to_string(),
    }
}

#[cfg(windows)]
fn capture_foreground_sample(afk_threshold_sec: u64) -> Option<ForegroundSample> {
    use windows::core::PWSTR;
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::SystemInformation::GetTickCount;
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32,
        PROCESS_QUERY_LIMITED_INFORMATION,
    };
    use windows::Win32::UI::Input::KeyboardAndMouse::{GetLastInputInfo, LASTINPUTINFO};
    use windows::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId,
    };

    unsafe {
        // 1. Check user inactivity (AFK)
        let mut lii = LASTINPUTINFO {
            cbSize: std::mem::size_of::<LASTINPUTINFO>() as u32,
            dwTime: 0,
        };
        if GetLastInputInfo(&mut lii).as_bool() {
            let now_ticks = GetTickCount();
            let idle_ms = now_ticks.wrapping_sub(lii.dwTime) as u64;
            if idle_ms >= afk_threshold_sec.saturating_mul(1000) {
                return Some(ForegroundSample {
                    app_id: "afk".into(),
                    app_name: "Inactif".into(),
                    window_title: None,
                    is_afk: true,
                });
            }
        }

        // 2. Get foreground window handle
        let hwnd = GetForegroundWindow();
        if hwnd.0.is_null() {
            return None;
        }

        // 3. Window title (UTF-16 -> UTF-8)
        let len = GetWindowTextLengthW(hwnd);
        let window_title = if len > 0 {
            let mut buf = vec![0u16; (len + 1) as usize];
            let read = GetWindowTextW(hwnd, &mut buf);
            if read > 0 {
                let title = String::from_utf16_lossy(&buf[..read as usize]).trim().to_string();
                if title.is_empty() {
                    None
                } else {
                    Some(title)
                }
            } else {
                None
            }
        } else {
            None
        };

        // 4. Process executable name
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        if pid == 0 {
            return None;
        }

        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut path_buf = vec![0u16; 1024];
        let mut size = path_buf.len() as u32;
        let query_ok = QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_WIN32,
            PWSTR(path_buf.as_mut_ptr()),
            &mut size,
        )
        .is_ok();
        let _ = CloseHandle(handle);

        if !query_ok || size == 0 {
            return None;
        }

        let full_path = String::from_utf16_lossy(&path_buf[..size as usize]);
        let exe_name = full_path
            .rsplit(['\\', '/'])
            .next()
            .unwrap_or("unknown.exe")
            .to_string();

        Some(ForegroundSample {
            app_name: friendly_app_name(&exe_name),
            app_id: exe_name,
            window_title,
            is_afk: false,
        })
    }
}

#[cfg(not(windows))]
fn capture_foreground_sample(_afk_threshold_sec: u64) -> Option<ForegroundSample> {
    None
}
