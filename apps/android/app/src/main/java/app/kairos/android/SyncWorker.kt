package app.kairos.android

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.os.Build
import androidx.core.app.NotificationCompat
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
import java.net.Proxy
import java.time.Instant
import java.time.format.DateTimeFormatter
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLException

class SyncWorker(appContext: Context, params: WorkerParameters) : Worker(appContext, params) {
    override fun doWork(): Result {
        val outcome = SyncEngine.collectAndSync(applicationContext)
        return if (outcome.ok) Result.success() else Result.retry()
    }
}

data class SyncOutcome(val ok: Boolean, val message: String)

object SyncEngine {
    private const val UNIQUE_SYNC_WORK = "kairos_periodic_sync"
    private const val SECURITY_CHANNEL_ID = "kairos_security_alerts"
    private val JSON_MEDIA = "application/json; charset=utf-8".toMediaType()

    // Hardened client: ignores rogue system HTTP proxies + relies on strict system-CA TLS only
    private val httpClient = OkHttpClient.Builder()
        .proxy(Proxy.NO_PROXY)
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .writeTimeout(25, TimeUnit.SECONDS)
        .build()

    private fun notifySecurityAlert(context: Context, body: String) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val ch = NotificationChannel(
                SECURITY_CHANNEL_ID,
                "Alertes Sécurité Kairos",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Alerte immédiate en cas de tentative d'interception TLS/MITM."
            }
            nm.createNotificationChannel(ch)
        }
        val notif = NotificationCompat.Builder(context, SECURITY_CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle("Alerte Sécurité Kairos — Interception bloquée")
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()
        nm.notify(9911, notif)
    }

    fun ensurePeriodicSyncScheduled(context: Context) {
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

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

        if (!cfg.apiUrl.startsWith("https://")) {
            val alert = "URL non sécurisée (HTTP) bloquée. Kairos exige HTTPS strict."
            notifySecurityAlert(context, alert)
            return SyncOutcome(false, alert)
        }

        UsageCollector.collectIntoStore(context, store)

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
                if (res.code == 401) {
                    val alert = "Token d'appareil refusé ou révoqué sur le serveur."
                    notifySecurityAlert(context, alert)
                    return SyncOutcome(false, alert)
                }
                if (!res.isSuccessful) {
                    return SyncOutcome(false, "Erreur serveur HTTP ${res.code}")
                }
                store.markSynced(batch.map { it.clientEventId })
                store.setLastSyncIso(DateTimeFormatter.ISO_INSTANT.format(Instant.now()))
                SyncOutcome(true, "Synchro Android OK (${batch.size} sessions envoyées).")
            }
        } catch (ssl: SSLException) {
            val alert = "Certificat TLS suspect ou tentative d'interception Wi-Fi/MITM détectée ! Envoi bloqué, aucune donnée transmise."
            notifySecurityAlert(context, alert)
            SyncOutcome(false, "ALERTE SÉCURITÉ : $alert")
        } catch (e: Exception) {
            SyncOutcome(false, "Hors-ligne (${batch.size} sessions gardées en tampon local).")
        }
    }
}
