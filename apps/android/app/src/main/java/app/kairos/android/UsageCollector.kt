package app.kairos.android

import android.app.AppOpsManager
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Process
import java.time.Instant
import java.time.format.DateTimeFormatter

/**
 * Reconstructs exact foreground app intervals from Android's native UsageStatsManager events.
 * Zero continuous battery drain: Android itself logs ACTIVITY_RESUMED / ACTIVITY_PAUSED at ms precision.
 */
object UsageCollector {
    private val DEFAULT_IGNORED_PACKAGES = setOf(
        "com.sec.android.app.launcher",
        "com.android.systemui",
        "com.google.android.apps.nexuslauncher",
        "com.android.launcher3"
    )

    fun hasUsageStatsPermission(context: Context): Boolean {
        val appOps = context.getSystemService(Context.APP_OPS_SERVICE) as AppOpsManager
        val mode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            appOps.unsafeCheckOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.packageName
            )
        } else {
            @Suppress("DEPRECATION")
            appOps.checkOpNoThrow(
                AppOpsManager.OPSTR_GET_USAGE_STATS,
                Process.myUid(),
                context.packageName
            )
        }
        return mode == AppOpsManager.MODE_ALLOWED
    }

    fun collectIntoStore(context: Context, store: LocalStore): Int {
        val cfg = store.loadConfig() ?: return 0
        if (!hasUsageStatsPermission(context)) return 0

        val usm = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        val nowMs = System.currentTimeMillis()
        // Overlap 2 min to cleanly catch sessions spanning previous cursor without duplicates
        val lastCursor = store.getLastEventCursorMs()
        val queryStart = (lastCursor - 2 * 60 * 1000L).coerceAtLeast(nowMs - 7L * 86_400_000L)

        val events = usm.queryEvents(queryStart, nowMs) ?: return 0
        val event = UsageEvents.Event()

        var activePkg: String? = null
        var activeStartMs: Long = 0L
        var latestEventMs = lastCursor
        var collectedCount = 0

        val pm = context.packageManager
        val labelCache = mutableMapOf<String, String>()

        fun emitSession(pkg: String, startMs: Long, endMs: Long) {
            val durationSec = (endMs - startMs) / 1000L
            if (durationSec < 2L) return
            if (pkg in DEFAULT_IGNORED_PACKAGES || cfg.ignoredAppIds.any { it.equals(pkg, true) }) {
                return
            }

            val appName = labelCache.getOrPut(pkg) { resolveAppLabel(pm, pkg) }
            val encrypted = KairosCrypto.encryptSessionPayload(pkg, appName, cfg.masterKeyBase64)
            // Deterministic clientEventId per (package, startMs) guarantees 0 duplicates across re-scans
            val clientEventId = "and-${pkg.hashCode().toUInt()}-$startMs"

            store.upsertSession(
                PendingSession(
                    clientEventId = clientEventId,
                    startedAt = DateTimeFormatter.ISO_INSTANT.format(Instant.ofEpochMilli(startMs)),
                    endedAt = DateTimeFormatter.ISO_INSTANT.format(Instant.ofEpochMilli(endMs)),
                    durationSec = durationSec,
                    encryptedPayload = encrypted
                )
            )
            collectedCount += 1
        }

        while (events.hasNextEvent()) {
            events.getNextEvent(event)
            val ts = event.timeStamp
            if (ts > latestEventMs) latestEventMs = ts
            val pkg = event.packageName ?: continue

            when (event.eventType) {
                UsageEvents.Event.ACTIVITY_RESUMED -> {
                    if (activePkg != null && activePkg != pkg && activeStartMs > 0L && ts > activeStartMs) {
                        emitSession(activePkg!!, activeStartMs, ts)
                    }
                    if (activePkg != pkg) {
                        activePkg = pkg
                        activeStartMs = ts
                    }
                }
                UsageEvents.Event.ACTIVITY_PAUSED,
                UsageEvents.Event.ACTIVITY_STOPPED -> {
                    if (activePkg == pkg && activeStartMs > 0L && ts > activeStartMs) {
                        emitSession(pkg, activeStartMs, ts)
                        activePkg = null
                        activeStartMs = 0L
                    }
                }
                UsageEvents.Event.SCREEN_NON_INTERACTIVE -> {
                    if (activePkg != null && activeStartMs > 0L && ts > activeStartMs) {
                        emitSession(activePkg!!, activeStartMs, ts)
                        activePkg = null
                        activeStartMs = 0L
                    }
                }
            }
        }

        // If an app is still open right now, emit up to nowMs (idempotent clientEventId will extend it next sync!)
        if (activePkg != null && activeStartMs > 0L && nowMs > activeStartMs + 2000L) {
            emitSession(activePkg!!, activeStartMs, nowMs)
        }

        store.setLastEventCursorMs(latestEventMs.coerceAtLeast(nowMs - 60_000L))
        return collectedCount
    }

    private fun resolveAppLabel(pm: PackageManager, pkg: String): String {
        return try {
            val info = pm.getApplicationInfo(pkg, 0)
            pm.getApplicationLabel(info).toString().ifBlank { pkg }
        } catch (_: Exception) {
            pkg.substringAfterLast('.').replaceFirstChar { it.uppercase() }
        }
    }
}
