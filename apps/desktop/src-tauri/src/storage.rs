use directories::ProjectDirs;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NativeConfig {
    pub api_url: String,
    pub device_id: String,
    pub device_name: String,
    pub device_token: String,
    pub master_key_base64: String,
    #[serde(default = "default_afk_threshold")]
    pub afk_threshold_sec: u64,
    #[serde(default)]
    pub mask_title_keywords: Vec<String>,
    #[serde(default)]
    pub ignored_app_ids: Vec<String>,
}

fn default_afk_threshold() -> u64 {
    180
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueuedSession {
    pub client_event_id: String,
    pub started_at: String,
    pub ended_at: String,
    pub duration_sec: i64,
    pub encrypted_payload: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DailyRecapConfig {
    pub enabled: bool,
    pub time_hm: String, // "21:30"
    pub last_sent_date: Option<String>,
}

impl Default for DailyRecapConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            time_hm: "21:30".to_string(),
            last_sent_date: None,
        }
    }
}

pub struct LocalStore {
    conn: Mutex<Connection>,
}

impl LocalStore {
    pub fn open() -> Result<Self, String> {
        let db_path = resolve_db_path();
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent)
                .map_err(|e| format!("Failed to create app data directory: {e}"))?;
        }
        let conn =
            Connection::open(&db_path).map_err(|e| format!("Failed to open SQLite DB: {e}"))?;

        conn.execute_batch(
            "
            PRAGMA journal_mode = WAL;
            CREATE TABLE IF NOT EXISTS kv (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS pending_sessions (
                client_event_id TEXT PRIMARY KEY,
                started_at TEXT NOT NULL,
                ended_at TEXT NOT NULL,
                duration_sec INTEGER NOT NULL,
                encrypted_payload TEXT NOT NULL,
                synced INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS idx_pending_synced ON pending_sessions(synced, started_at);
            ",
        )
        .map_err(|e| format!("Failed to initialize SQLite tables: {e}"))?;

        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    pub fn save_config(&self, cfg: &NativeConfig) -> Result<(), String> {
        let json = serde_json::to_string(cfg).map_err(|e| e.to_string())?;
        self.set_kv("native_config", &json)
    }

    pub fn load_config(&self) -> Option<NativeConfig> {
        let raw = self.get_kv("native_config")?;
        serde_json::from_str(&raw).ok()
    }

    pub fn clear_config(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM kv WHERE key = 'native_config'", [])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn save_recap_config(&self, cfg: &DailyRecapConfig) -> Result<(), String> {
        let json = serde_json::to_string(cfg).map_err(|e| e.to_string())?;
        self.set_kv("daily_recap", &json)
    }

    pub fn load_recap_config(&self) -> DailyRecapConfig {
        self.get_kv("daily_recap")
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default()
    }

    pub fn set_last_sync(&self, iso: &str) -> Result<(), String> {
        self.set_kv("last_sync_at", iso)
    }

    pub fn get_last_sync(&self) -> Option<String> {
        self.get_kv("last_sync_at")
    }

    pub fn upsert_session(&self, session: &QueuedSession) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO pending_sessions (client_event_id, started_at, ended_at, duration_sec, encrypted_payload, synced)
             VALUES (?1, ?2, ?3, ?4, ?5, 0)
             ON CONFLICT(client_event_id) DO UPDATE SET
               ended_at = excluded.ended_at,
               duration_sec = excluded.duration_sec,
               encrypted_payload = excluded.encrypted_payload,
               synced = 0",
            params![
                session.client_event_id,
                session.started_at,
                session.ended_at,
                session.duration_sec,
                session.encrypted_payload
            ],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn fetch_unsynced_batch(&self, limit: usize) -> Result<Vec<QueuedSession>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT client_event_id, started_at, ended_at, duration_sec, encrypted_payload
                 FROM pending_sessions
                 WHERE synced = 0
                 ORDER BY started_at ASC
                 LIMIT ?1",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![limit as i64], |row| {
                Ok(QueuedSession {
                    client_event_id: row.get(0)?,
                    started_at: row.get(1)?,
                    ended_at: row.get(2)?,
                    duration_sec: row.get(3)?,
                    encrypted_payload: row.get(4)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut out = Vec::new();
        for item in rows {
            out.push(item.map_err(|e| e.to_string())?);
        }
        Ok(out)
    }

    pub fn mark_synced(&self, ids: &[String]) -> Result<(), String> {
        if ids.is_empty() {
            return Ok(());
        }
        let mut conn = self.conn.lock().map_err(|e| e.to_string())?;
        let tx = conn.transaction().map_err(|e| e.to_string())?;
        {
            let mut stmt = tx
                .prepare("UPDATE pending_sessions SET synced = 1 WHERE client_event_id = ?1")
                .map_err(|e| e.to_string())?;
            for id in ids {
                stmt.execute(params![id]).map_err(|e| e.to_string())?;
            }
        }
        // Prune synced rows older than 7 days to keep local DB tiny
        tx.execute(
            "DELETE FROM pending_sessions WHERE synced = 1 AND ended_at < datetime('now', '-7 days')",
            [],
        )
        .ok();
        tx.commit().map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn count_pending(&self) -> i64 {
        let Ok(conn) = self.conn.lock() else {
            return 0;
        };
        conn.query_row(
            "SELECT COUNT(*) FROM pending_sessions WHERE synced = 0",
            [],
            |row| row.get::<_, i64>(0),
        )
        .unwrap_or(0)
    }

    fn set_kv(&self, key: &str, value: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO kv (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![key, value],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    fn get_kv(&self, key: &str) -> Option<String> {
        let conn = self.conn.lock().ok()?;
        conn.query_row("SELECT value FROM kv WHERE key = ?1", params![key], |row| {
            row.get::<_, String>(0)
        })
        .ok()
    }
}

fn resolve_db_path() -> PathBuf {
    if let Some(dirs) = ProjectDirs::from("app", "kairos", "Kairos") {
        dirs.data_local_dir().join("kairos_local.db")
    } else {
        PathBuf::from("kairos_local.db")
    }
}
