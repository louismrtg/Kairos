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
 * Cleanly separates Gemini, Google Lens, Google Discover, Google Search, and all standalone Google apps.
 */
object UsageCollector {
    private val DEFAULT_IGNORED_PACKAGES = setOf(
        "com.sec.android.app.launcher",
        "com.android.systemui",
        "com.google.android.apps.nexuslauncher",
        "com.android.launcher3"
    )

    private const val GOOGLE_APP_PKG = "com.google.android.googlequicksearchbox"
    private const val GEMINI_VIRTUAL_PKG = "com.google.android.apps.bard"
    private const val LENS_VIRTUAL_PKG = "com.google.ar.lens"
    private const val DISCOVER_VIRTUAL_PKG = "com.google.android.googlequicksearchbox.discover"

    private val EXPLICIT_GOOGLE_LABELS = mapOf(
        GEMINI_VIRTUAL_PKG to "Gemini",
        LENS_VIRTUAL_PKG to "Google Lens",
        DISCOVER_VIRTUAL_PKG to "Google Discover",
        GOOGLE_APP_PKG to "Google",
        "com.google.android.gm" to "Gmail",
        "com.google.android.apps.docs" to "Google Drive",
        "com.google.android.apps.docs.editors.docs" to "Google Docs",
        "com.google.android.apps.docs.editors.sheets" to "Google Sheets",
        "com.google.android.apps.docs.editors.slides" to "Google Slides",
        "com.google.android.calendar" to "Google Agenda",
        "com.google.android.apps.maps" to "Google Maps",
        "com.google.android.apps.photos" to "Google Photos",
        "com.google.android.keep" to "Google Keep",
        "com.google.android.apps.translate" to "Google Traduction",
        "com.google.android.apps.tachyon" to "Google Meet",
        "com.google.android.apps.meetings" to "Google Meet",
        "com.android.chrome" to "Chrome",
        "com.google.android.youtube" to "YouTube",
        "com.google.android.apps.youtube.music" to "YouTube Music",
        "com.google.android.apps.messaging" to "Google Messages"
    )

    private fun resolveEffectiveApp(
        rawPkg: String,
        className: String?,
        previouslyGemini: Boolean
    ): Pair<String, String?> {
        if (rawPkg == GEMINI_VIRTUAL_PKG) {
            return GEMINI_VIRTUAL_PKG to "Gemini"
        }
        if (rawPkg == GOOGLE_APP_PKG) {
            val lower = className?.lowercase().orEmpty()
            if (
                lower.contains("robin") ||
                lower.contains("gemini") ||
                lower.contains("bard") ||
                lower.contains("assistant.surfaces") ||
                lower.contains("voiceinteraction") ||
                lower.contains(".nga.") ||
                lower.contains(".opa.")
            ) {
                return GEMINI_VIRTUAL_PKG to "Gemini"
            }
            if (lower.contains("lens")) {
                return LENS_VIRTUAL_PKG to "Google Lens"
            }
            if (lower.contains("discover") || lower.contains("feed")) {
                return DISCOVER_VIRTUAL_PKG to "Google Discover"
            }
            // If Gemini just launched and handed off to an internal Google assistant/trampoline activity, stay in Gemini
            if (previouslyGemini && (lower.contains("assistant") || lower.contains("trampoline") || lower.contains("deeplink") || lower.contains("translucen"))) {
                return GEMINI_VIRTUAL_PKG to "Gemini"
            }
            return GOOGLE_APP_PKG to "Google"
        }
        val explicit = EXPLICIT_GOOGLE_LABELS[rawPkg]
        return rawPkg to explicit
    }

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
        val lastCursor = store.getLastEventCursorMs()
        val queryStart = (lastCursor - 2 * 60 * 1000L).coerceAtLeast(nowMs - 7L * 86_400_000L)

        val events = usm.queryEvents(queryStart, nowMs) ?: return 0
        val event = UsageEvents.Event()

        var activeAppId: String? = null
        var activeExplicitName: String? = null
        var activeStartMs: Long = 0L
        var latestEventMs = lastCursor
        var collectedCount = 0

        val pm = context.packageManager
        val labelCache = mutableMapOf<String, String>()

        fun emitSession(appId: String, explicitName: String?, startMs: Long, endMs: Long) {
            val durationSec = (endMs - startMs) / 1000L
            if (durationSec < 2L) return
            if (appId in DEFAULT_IGNORED_PACKAGES || cfg.ignoredAppIds.any { it.equals(appId, true) }) {
                return
            }

            val appName = explicitName ?: labelCache.getOrPut(appId) { resolveAppLabel(pm, appId) }
            val encrypted = KairosCrypto.encryptSessionPayload(appId, appName, cfg.masterKeyBase64)
            val clientEventId = "and-${appId.hashCode().toUInt()}-$startMs"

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
            val rawPkg = event.packageName ?: continue
            val (effectiveAppId, explicitName) = resolveEffectiveApp(
                rawPkg,
                event.className,
                activeAppId == GEMINI_VIRTUAL_PKG
            )

            when (event.eventType) {
                UsageEvents.Event.ACTIVITY_RESUMED -> {
                    if (activeAppId != null && activeAppId != effectiveAppId && activeStartMs > 0L && ts > activeStartMs) {
                        emitSession(activeAppId!!, activeExplicitName, activeStartMs, ts)
                    }
                    if (activeAppId != effectiveAppId) {
                        activeAppId = effectiveAppId
                        activeExplicitName = explicitName
                        activeStartMs = ts
                    }
                }
                UsageEvents.Event.ACTIVITY_PAUSED,
                UsageEvents.Event.ACTIVITY_STOPPED -> {
                    // Close when matching effectiveAppId OR when Google quicksearchbox pauses any of its virtual sub-apps
                    val isGoogleVirtualActive = activeAppId == GEMINI_VIRTUAL_PKG ||
                        activeAppId == LENS_VIRTUAL_PKG ||
                        activeAppId == DISCOVER_VIRTUAL_PKG
                    val matchesActive = activeAppId == effectiveAppId ||
                        (rawPkg == GOOGLE_APP_PKG && isGoogleVirtualActive)
                    if (matchesActive && activeAppId != null && activeStartMs > 0L && ts > activeStartMs) {
                        emitSession(activeAppId!!, activeExplicitName, activeStartMs, ts)
                        activeAppId = null
                        activeExplicitName = null
                        activeStartMs = 0L
                    }
                }
                UsageEvents.Event.SCREEN_NON_INTERACTIVE -> {
                    if (activeAppId != null && activeStartMs > 0L && ts > activeStartMs) {
                        emitSession(activeAppId!!, activeExplicitName, activeStartMs, ts)
                        activeAppId = null
                        activeExplicitName = null
                        activeStartMs = 0L
                    }
                }
            }
        }

        if (activeAppId != null && activeStartMs > 0L && nowMs > activeStartMs + 2000L) {
            emitSession(activeAppId!!, activeExplicitName, activeStartMs, nowMs)
        }

        store.setLastEventCursorMs(latestEventMs.coerceAtLeast(nowMs - 60_000L))
        return collectedCount
    }

    private fun resolveAppLabel(pm: PackageManager, pkg: String): String {
        EXPLICIT_GOOGLE_LABELS[pkg]?.let { return it }
        return try {
            val info = pm.getApplicationInfo(pkg, 0)
            pm.getApplicationLabel(info).toString().ifBlank { pkg }
        } catch (_: Exception) {
            pkg.substringAfterLast('.').replaceFirstChar { it.uppercase() }
        }
    }
}
