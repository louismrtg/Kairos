package app.kairos.android

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.time.Instant
import java.time.format.DateTimeFormatter
import java.util.concurrent.TimeUnit

class SyncWorker(appContext: Context, params: WorkerParameters) : Worker(appContext, params) {
    override fun doWork(): Result {
        val outcome = SyncEngine.collectAndSync(applicationContext)
        return if (outcome.ok) Result.success() else Result.retry()
    }
}

data class SyncOutcome(val ok: Boolean, val message: String)

object SyncEngine {
    private const val UNIQUE_SYNC_WORK = "kairos_periodic_sync"
    private val JSON_MEDIA = "application/json; charset=utf-8".toMediaType()
    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .writeTimeout(25, TimeUnit.SECONDS)
        .build()

    fun ensurePeriodicSyncScheduled(context: Context) {
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

        // 15 minutes is Android WorkManager's battery-efficient minimum interval
        val request = PeriodicWorkRequestBuilder<SyncWorker>(15, TimeUnit.MINUTES)
            .setConstraints(constraints)
            .build()

        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            UNIQUE_SYNC_WORK,
            ExistingPeriodicWorkPolicy.KEEP,
            request
        )
    }

    fun collectAndSync(context: Context): SyncOutcome {
        val store = LocalStore(context)
        val cfg = store.loadConfig()
            ?: return SyncOutcome(false, "Appareil non configuré.")

        // 1. Pull latest usage events from Android into local encrypted SQLite queue
        UsageCollector.collectIntoStore(context, store)

        // 2. Upload pending encrypted batch
        val batch = store.fetchUnsyncedBatch(250)
        if (batch.isEmpty()) {
            store.setLastSyncIso(DateTimeFormatter.ISO_INSTANT.format(Instant.now()))
            return SyncOutcome(true, "Tout est déjà synchronisé.")
        }

        val sessionsArr = JSONArray()
        for (s in batch) {
            sessionsArr.put(
                JSONObject().apply {
                    put("clientEventId", s.clientEventId)
                    put("startedAt", s.startedAt)
                    put("endedAt", s.endedAt)
                    put("durationSec", s.durationSec)
                    put("encryptedPayload", s.encryptedPayload)
                }
            )
        }

        val bodyJson = JSONObject().apply {
            put("appVersion", BuildConfig.VERSION_NAME)
            put("sessions", sessionsArr)
        }.toString()

        val req = Request.Builder()
            .url("${cfg.apiUrl}/api/sync")
            .header("Authorization", "Bearer ${cfg.deviceToken}")
            .post(bodyJson.toRequestBody(JSON_MEDIA))
            .build()

        return try {
            httpClient.newCall(req).execute().use { res ->
                if (!res.isSuccessful) {
                    return SyncOutcome(false, "Erreur serveur HTTP ${res.code}")
                }
                store.markSynced(batch.map { it.clientEventId })
                store.setLastSyncIso(DateTimeFormatter.ISO_INSTANT.format(Instant.now()))
                SyncOutcome(true, "Synchro Android OK (${batch.size} sessions envoyées).")
            }
        } catch (e: Exception) {
            SyncOutcome(false, "Hors-ligne (${batch.size} sessions gardées en tampon local).")
        }
    }
}
