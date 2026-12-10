mod crypto;
mod recap;
mod storage;
mod sync;
mod tracker;

use serde::Serialize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc,
};
use storage::{DailyRecapConfig, LocalStore, NativeConfig};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, State, WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_updater::UpdaterExt;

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
async fn sync_now(state: State<'_, AppState>) -> Result<String, String> {
    sync::sync_pending_once(&state.store).await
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
async fn check_for_update(app: AppHandle) -> Result<UpdateCheckResponse, String> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let updater = app.updater().map_err(|e| e.to_string())?;
    match updater.check().await {
        Ok(Some(update)) => Ok(UpdateCheckResponse {
            available: true,
            current_version: current,
            latest_version: Some(update.version),
            release_notes: update.body,
        }),
        Ok(None) => Ok(UpdateCheckResponse {
            available: false,
            current_version: current,
            latest_version: None,
            release_notes: None,
        }),
        Err(e) => Err(format!("Vérification mise à jour impossible : {e}")),
    }
}

#[tauri::command]
async fn install_update(app: AppHandle) -> Result<(), String> {
    let updater = app.updater().map_err(|e| e.to_string())?;
    if let Some(update) = updater.check().await.map_err(|e| e.to_string())? {
        update
            .download_and_install(|_, _| {}, || {})
            .await
            .map_err(|e| e.to_string())?;
        app.restart();
    }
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
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(AppState {
            store: Arc::clone(&store),
            paused: Arc::clone(&paused),
        })
        .setup(move |app| {
            // Enable Windows autostart cleanly on first run
            let _ = app.autolaunch().enable();

            // Start native Win32 foreground tracker, 5-min sync worker, and daily recap scheduler
            tracker::spawn_tracker(Arc::clone(&store_for_setup), Arc::clone(&paused_for_setup));
            sync::spawn_sync_loop(Arc::clone(&store_for_setup));
            recap::spawn_daily_recap_scheduler(app.handle().clone(), Arc::clone(&store_for_setup));

            // System Tray Menu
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
                        tauri::async_runtime::spawn(async move {
                            let _ = sync::sync_pending_once(&s).await;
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
                            let _ = sync::sync_pending_once(&s).await;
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

            // Start hidden in System Tray when launched automatically by Windows
            if std::env::args().any(|a| a == "--minimized") {
                if let Some(win) = app.get_webview_window("main") {
                    let _ = win.hide();
                }
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            // Closing the window hides Kairos to the System Tray instead of killing tracking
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
            check_for_update,
            install_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running Kairos desktop application");
}
