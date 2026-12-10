package app.kairos.android

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.Calendar
import java.util.concurrent.TimeUnit

class DailyRecapWorker(appContext: Context, params: WorkerParameters) : Worker(appContext, params) {
    override fun doWork(): Result {
        // Sync latest data before notifying so the evening report is up to date
        SyncEngine.collectAndSync(applicationContext)
        DailyRecapHelper.showNotification(
            applicationContext,
            "Kairos — Bilan de ta journée Prépa",
            "Ton récap multi-appareils (Legion, S21+, Tab S7+) est prêt. Touche pour voir ton rapport !"
        )
        return Result.success()
    }
}

object DailyRecapHelper {
    private const val CHANNEL_ID = "kairos_daily_recap"
    private const val UNIQUE_RECAP_WORK = "kairos_daily_recap_work"

    fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Récapitulatif quotidien Kairos",
                NotificationManager.IMPORTANCE_DEFAULT
            ).apply {
                description = "Notification du soir avec ton bilan Prépa multi-appareils."
            }
            nm.createNotificationChannel(channel)
        }
    }

    fun showNotification(context: Context, title: String, body: String) {
        ensureChannel(context)
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        val pi = PendingIntent.getActivity(
            context,
            1001,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val notif = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_recent_history)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(pi)
            .setAutoCancel(true)
            .build()

        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.notify(2026, notif)
    }

    fun schedule(context: Context, enabled: Boolean, timeHm: String) {
        val wm = WorkManager.getInstance(context)
        if (!enabled) {
            wm.cancelUniqueWork(UNIQUE_RECAP_WORK)
            return
        }

        val parts = timeHm.split(":")
        val hour = parts.getOrNull(0)?.toIntOrNull()?.coerceIn(0, 23) ?: 21
        val minute = parts.getOrNull(1)?.toIntOrNull()?.coerceIn(0, 59) ?: 30

        val now = Calendar.getInstance()
        val target = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, hour)
            set(Calendar.MINUTE, minute)
            set(Calendar.SECOND, 0)
            if (before(now)) add(Calendar.DAY_OF_YEAR, 1)
        }

        val initialDelayMs = (target.timeInMillis - now.timeInMillis).coerceAtLeast(1000L)
        val request = PeriodicWorkRequestBuilder<DailyRecapWorker>(24, TimeUnit.HOURS)
            .setInitialDelay(initialDelayMs, TimeUnit.MILLISECONDS)
            .build()

        wm.enqueueUniquePeriodicWork(
            UNIQUE_RECAP_WORK,
            ExistingPeriodicWorkPolicy.UPDATE,
            request
        )
    }
}
