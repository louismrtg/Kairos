use crate::storage::LocalStore;
use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use std::time::Duration;

const SYNC_INTERVAL_SECS: u64 = 300; // Every 5 minutes automatically
const MAX_BATCH_SIZE: usize = 250;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SyncPayload<'a> {
    app_version: &'a str,
    sessions: Vec<SyncSessionDto>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct SyncSessionDto {
    client_event_id: String,
    started_at: String,
    ended_at: String,
    duration_sec: i64,
    encrypted_payload: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct SyncResponse {
    accepted: i64,
    updated: i64,
    duplicates: i64,
}

pub fn spawn_sync_loop(store: Arc<LocalStore>) {
    tauri::async_runtime::spawn(async move {
        // Initial short delay after boot so network stack is ready
        tokio::time::sleep(Duration::from_secs(20)).await;
        loop {
            let _ = sync_pending_once(&store).await;
            tokio::time::sleep(Duration::from_secs(SYNC_INTERVAL_SECS)).await;
        }
    });
}

pub async fn sync_pending_once(store: &LocalStore) -> Result<String, String> {
    let Some(cfg) = store.load_config() else {
        return Ok("Non configuré — en attente de connexion.".into());
    };

    let batch = store.fetch_unsynced_batch(MAX_BATCH_SIZE)?;
    if batch.is_empty() {
        let now_iso = Utc::now().to_rfc3339();
        let _ = store.set_last_sync(&now_iso);
        return Ok("Aucune nouvelle session locale à envoyer.".into());
    }

    let ids: Vec<String> = batch.iter().map(|s| s.client_event_id.clone()).collect();
    let payload = SyncPayload {
        app_version: env!("CARGO_PKG_VERSION"),
        sessions: batch
            .into_iter()
            .map(|s| SyncSessionDto {
                client_event_id: s.client_event_id,
                started_at: s.started_at,
                ended_at: s.ended_at,
                duration_sec: s.duration_sec,
                encrypted_payload: s.encrypted_payload,
            })
            .collect(),
    };

    let endpoint = format!("{}/api/sync", cfg.api_url.trim_end_matches('/'));
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(25))
        .build()
        .map_err(|e| format!("HTTP client error: {e}"))?;

    let res = client
        .post(&endpoint)
        .bearer_auth(&cfg.device_token)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Serveur injoignable (mode hors-ligne conservé) : {e}"))?;

    if !res.status().is_success() {
        let status = res.status();
        let text = res.text().await.unwrap_or_default();
        return Err(format!("Erreur serveur {status} : {text}"));
    }

    let summary = res
        .json::<SyncResponse>()
        .await
        .unwrap_or(SyncResponse {
            accepted: ids.len() as i64,
            updated: 0,
            duplicates: 0,
        });

    store.mark_synced(&ids)?;
    let _ = store.set_last_sync(&Utc::now().to_rfc3339());

    Ok(format!(
        "Synchro OK : {} nouvelles, {} mises à jour, {} doublons.",
        summary.accepted, summary.updated, summary.duplicates
    ))
}
