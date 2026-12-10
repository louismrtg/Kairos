package app.kairos.android

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import org.json.JSONArray
import org.json.JSONObject

data class AndroidNativeConfig(
    val apiUrl: String,
    val deviceId: String,
    val deviceName: String,
    val deviceToken: String,
    val masterKeyBase64: String,
    val ignoredAppIds: Set<String>
)

data class PendingSession(
    val clientEventId: String,
    val startedAt: String,
    val endedAt: String,
    val durationSec: Long,
    val encryptedPayload: String
)

class LocalStore(context: Context) :
    SQLiteOpenHelper(context.applicationContext, "kairos_android.db", null, 1) {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS kv (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS pending_sessions (
                client_event_id TEXT PRIMARY KEY,
                started_at TEXT NOT NULL,
                ended_at TEXT NOT NULL,
                duration_sec INTEGER NOT NULL,
                encrypted_payload TEXT NOT NULL,
                synced INTEGER NOT NULL DEFAULT 0
            )
            """.trimIndent()
        )
        db.execSQL(
            "CREATE INDEX IF NOT EXISTS idx_pending_synced ON pending_sessions(synced, started_at)"
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) = Unit

    fun saveConfigJson(jsonStr: String) {
        setKv("native_config", jsonStr)
    }

    fun loadRawConfigJson(): String? = getKv("native_config")

    fun clearConfig() {
        writableDatabase.delete("kv", "key = ?", arrayOf("native_config"))
    }

    fun loadConfig(): AndroidNativeConfig? {
        val raw = getKv("native_config") ?: return null
        return try {
            val obj = JSONObject(raw)
            val ignored = mutableSetOf<String>()
            val arr: JSONArray? = obj.optJSONArray("ignoredAppIds")
            if (arr != null) {
                for (i in 0 until arr.length()) {
                    ignored.add(arr.optString(i))
                }
            }
            AndroidNativeConfig(
                apiUrl = obj.getString("apiUrl").trimEnd('/'),
                deviceId = obj.getString("deviceId"),
                deviceName = obj.optString("deviceName", "Android"),
                deviceToken = obj.getString("deviceToken"),
                masterKeyBase64 = obj.getString("masterKeyBase64"),
                ignoredAppIds = ignored
            )
        } catch (_: Exception) {
            null
        }
    }

    fun getLastEventCursorMs(): Long {
        return getKv("last_event_cursor_ms")?.toLongOrNull()
            ?: (System.currentTimeMillis() - 6 * 60 * 60 * 1000L) // First run: look back 6h
    }

    fun setLastEventCursorMs(ms: Long) {
        setKv("last_event_cursor_ms", ms.toString())
    }

    fun getLastSyncIso(): String? = getKv("last_sync_at")

    fun setLastSyncIso(iso: String) = setKv("last_sync_at", iso)

    fun upsertSession(session: PendingSession) {
        val values = ContentValues().apply {
            put("client_event_id", session.clientEventId)
            put("started_at", session.startedAt)
            put("ended_at", session.endedAt)
            put("duration_sec", session.durationSec)
            put("encrypted_payload", session.encryptedPayload)
            put("synced", 0)
        }
        writableDatabase.insertWithOnConflict(
            "pending_sessions",
            null,
            values,
            SQLiteDatabase.CONFLICT_REPLACE
        )
    }

    fun fetchUnsyncedBatch(limit: Int = 250): List<PendingSession> {
        val list = mutableListOf<PendingSession>()
        readableDatabase.rawQuery(
            """
            SELECT client_event_id, started_at, ended_at, duration_sec, encrypted_payload
            FROM pending_sessions
            WHERE synced = 0
            ORDER BY started_at ASC
            LIMIT ?
            """.trimIndent(),
            arrayOf(limit.toString())
        ).use { c ->
            while (c.moveToNext()) {
                list.add(
                    PendingSession(
                        clientEventId = c.getString(0),
                        startedAt = c.getString(1),
                        endedAt = c.getString(2),
                        durationSec = c.getLong(3),
                        encryptedPayload = c.getString(4)
                    )
                )
            }
        }
        return list
    }

    fun markSynced(ids: List<String>) {
        if (ids.isEmpty()) return
        val db = writableDatabase
        db.beginTransaction()
        try {
            val cv = ContentValues().apply { put("synced", 1) }
            for (id in ids) {
                db.update("pending_sessions", cv, "client_event_id = ?", arrayOf(id))
            }
            db.execSQL(
                "DELETE FROM pending_sessions WHERE synced = 1 AND ended_at < datetime('now', '-7 days')"
            )
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    fun countPending(): Int {
        readableDatabase.rawQuery(
            "SELECT COUNT(*) FROM pending_sessions WHERE synced = 0",
            null
        ).use { c ->
            return if (c.moveToFirst()) c.getInt(0) else 0
        }
    }

    private fun setKv(key: String, value: String) {
        val cv = ContentValues().apply {
            put("key", key)
            put("value", value)
        }
        writableDatabase.insertWithOnConflict("kv", null, cv, SQLiteDatabase.CONFLICT_REPLACE)
    }

    private fun getKv(key: String): String? {
        readableDatabase.rawQuery(
            "SELECT value FROM kv WHERE key = ?",
            arrayOf(key)
        ).use { c ->
            return if (c.moveToFirst()) c.getString(0) else null
        }
    }
}
