use crate::storage::LocalStore;
use chrono::Local;
use std::sync::Arc;
use std::time::Duration;
use tauri::AppHandle;
use tauri_plugin_notification::NotificationExt;

/// Checks every 60 seconds whether it is time to display the daily Prépa recap notification.
pub fn spawn_daily_recap_scheduler(app: AppHandle, store: Arc<LocalStore>) {
    tauri::async_runtime::spawn(async move {
        loop {
            tokio::time::sleep(Duration::from_secs(60)).await;
            let mut cfg = store.load_recap_config();
            if !cfg.enabled {
                continue;
            }

            let now = Local::now();
            let today = now.format("%Y-%m-%d").to_string();
            let hm = now.format("%H:%M").to_string();

            if cfg.last_sent_date.as_deref() == Some(today.as_str()) {
                continue;
            }

            if hm >= cfg.time_hm {
                let _ = app
                    .notification()
                    .builder()
                    .title("Kairos — Récapitulatif de ta journée")
                    .body("Ton bilan multi-appareils (Lenovo Legion, S21+, Tab S7+) est prêt ! Clique pour consulter ton rapport Prépa.")
                    .show();

                cfg.last_sent_date = Some(today);
                let _ = store.save_recap_config(&cfg);
            }
        }
    });
}
