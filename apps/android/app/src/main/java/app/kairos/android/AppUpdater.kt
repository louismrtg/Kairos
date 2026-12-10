package app.kairos.android

import android.content.Context
import android.content.Intent
import androidx.core.content.FileProvider
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

/**
 * Checks GitHub Releases (`android-latest.json`) and triggers 1-click APK self-update
 * on Samsung S21+ and Galaxy Tab S7+ without Google Play Store.
 */
object AppUpdater {
    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .build()

    fun checkLatestJson(): String {
        val current = BuildConfig.VERSION_NAME
        val repo = BuildConfig.GITHUB_REPO
        if (repo.contains("REPLACE_OWNER")) {
            return JSONObject().apply {
                put("available", false)
                put("currentVersion", current)
            }.toString()
        }

        val manifestUrl = "https://github.com/$repo/releases/latest/download/android-latest.json"
        return try {
            val req = Request.Builder().url(manifestUrl).get().build()
            httpClient.newCall(req).execute().use { res ->
                if (!res.isSuccessful) {
                    return JSONObject().apply {
                        put("available", false)
                        put("currentVersion", current)
                    }.toString()
                }
                val body = res.body?.string() ?: "{}"
                val manifest = JSONObject(body)
                val latest = manifest.optString("version", current).removePrefix("v")
                val notes = manifest.optString("notes", "")
                val downloadUrl = manifest.optString("url", "")
                val available = isNewerVersion(latest, current) && downloadUrl.isNotBlank()

                JSONObject().apply {
                    put("available", available)
                    put("currentVersion", current)
                    put("latestVersion", latest)
                    put("releaseNotes", notes)
                    put("downloadUrl", downloadUrl)
                }.toString()
            }
        } catch (_: Exception) {
            JSONObject().apply {
                put("available", false)
                put("currentVersion", current)
            }.toString()
        }
    }

    fun downloadAndPromptInstall(context: Context, apkUrl: String) {
        Thread {
            try {
                val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
                val apkFile = File(updatesDir, "kairos-update.apk")

                val req = Request.Builder().url(apkUrl).get().build()
                httpClient.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) return@Thread
                    val body = res.body ?: return@Thread
                    apkFile.outputStream().use { out ->
                        body.byteStream().copyTo(out)
                    }
                }

                val uri = FileProvider.getUriForFile(
                    context,
                    "${context.packageName}.fileprovider",
                    apkFile
                )
                val installIntent = Intent(Intent.ACTION_VIEW).apply {
                    setDataAndType(uri, "application/vnd.android.package-archive")
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                context.startActivity(installIntent)
            } catch (_: Exception) {
                // Silent failure; user can retry from Updates card
            }
        }.start()
    }

    private fun isNewerVersion(latest: String, current: String): Boolean {
        val lParts = latest.split('.').map { it.toIntOrNull() ?: 0 }
        val cParts = current.split('.').map { it.toIntOrNull() ?: 0 }
        val maxLen = maxOf(lParts.size, cParts.size)
        for (i in 0 until maxLen) {
            val l = lParts.getOrElse(i) { 0 }
            val c = cParts.getOrElse(i) { 0 }
            if (l != c) return l > c
        }
        return false
    }
}
