package app.kairos.android

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.widget.Toast
import androidx.core.content.FileProvider
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit

/**
 * Checks GitHub Releases (`android-latest.json`) and triggers 1-click in-place APK self-update
 * on Samsung S21+ and Galaxy Tab S7+ without Google Play Store.
 */
object AppUpdater {
    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(60, TimeUnit.SECONDS)
        .build()

    private fun showToast(context: Context, message: String) {
        Handler(Looper.getMainLooper()).post {
            Toast.makeText(context.applicationContext, message, Toast.LENGTH_LONG).show()
        }
    }

    fun checkLatestJson(): String {
        val current = BuildConfig.VERSION_NAME
        if (!BuildConfig.ALLOW_SELF_UPDATE) {
            return JSONObject().apply {
                put("available", false)
                put("currentVersion", current)
            }.toString()
        }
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
        if (!BuildConfig.ALLOW_SELF_UPDATE) {
            showToast(context, "Les mises à jour sont gérées par Google Play.")
            return
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            !context.packageManager.canRequestPackageInstalls()
        ) {
            showToast(context, "Autorise Kairos à installer des mises à jour puis réessaie.")
            val settingsIntent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:${context.packageName}")
            ).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(settingsIntent)
            return
        }

        showToast(context, "Téléchargement de la mise à jour Kairos...")

        Thread {
            try {
                val updatesDir = File(context.cacheDir, "updates").apply { mkdirs() }
                val apkFile = File(updatesDir, "kairos-update.apk")

                val req = Request.Builder().url(apkUrl).get().build()
                httpClient.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) {
                        showToast(context, "Téléchargement échoué (HTTP ${res.code}).")
                        return@Thread
                    }
                    val body = res.body ?: return@Thread
                    apkFile.outputStream().use { out ->
                        body.byteStream().copyTo(out)
                    }
                }

                if (!apkFile.exists() || apkFile.length() < 100_000L) {
                    showToast(context, "Fichier APK incomplet, réessaie.")
                    return@Thread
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
            } catch (e: Exception) {
                showToast(context, "Erreur mise à jour : ${e.message ?: "inconnue"}")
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
