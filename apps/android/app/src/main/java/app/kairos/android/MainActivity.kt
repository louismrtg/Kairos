package app.kairos.android

import android.Manifest
import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.PowerManager
import android.print.PrintAttributes
import android.print.PrintManager
import android.provider.MediaStore
import android.provider.Settings
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat
import org.json.JSONObject
import java.io.File

class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var store: LocalStore
    private var webReady = false

    companion object {
        @Volatile
        var pendingPairingUri: String? = null
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        capturePairingIntent(intent)

        // Ensure crisp white status-bar & nav-bar icons on pure black #050507 background
        WindowCompat.setDecorFitsSystemWindows(window, false)
        window.statusBarColor = 0xFF050507.toInt()
        window.navigationBarColor = 0xFF08080A.toInt()
        WindowInsetsControllerCompat(window, window.decorView).apply {
            isAppearanceLightStatusBars = false
            isAppearanceLightNavigationBars = false
        }

        store = LocalStore(this)
        SyncEngine.ensurePeriodicSyncScheduled(this)
        DailyRecapHelper.ensureChannel(this)
        requestNotificationPermissionIfNeeded()

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        // Root container padded cleanly by exact Android system bar insets (battery/clock + gesture bar)
        val rootContainer = FrameLayout(this).apply {
            setBackgroundColor(0xFF050507.toInt())
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        }

        webView = WebView(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            setBackgroundColor(0xFF050507.toInt())

            webViewClient = object : WebViewClientCompat() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest
                ): WebResourceResponse? {
                    return assetLoader.shouldInterceptRequest(request.url)
                }

                override fun onPageFinished(view: WebView, url: String?) {
                    super.onPageFinished(view, url)
                    webReady = true
                    dispatchPendingPairingToJs()
                }
            }

            addJavascriptInterface(KairosJsBridge(this@MainActivity, this, store), "KairosAndroid")
        }

        // Native Pull-to-Refresh wrapping WebView (only activates at top of scroll)
        swipeRefresh = SwipeRefreshLayout(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setProgressBackgroundColorSchemeColor(0xFF18181B.toInt())
            setColorSchemeColors(0xFFFAFAFA.toInt(), 0xFF3B82F6.toInt())
            setOnChildScrollUpCallback { _, _ -> webView.scrollY > 0 }
            setOnRefreshListener {
                Thread {
                    val result = SyncEngine.collectAndSync(this@MainActivity)
                    runOnUiThread {
                        val msg = JSONObject.quote(result.message)
                        webView.evaluateJavascript(
                            "window.dispatchEvent(new CustomEvent('kairos-pull-refresh', { detail: $msg }));",
                            null
                        )
                        isRefreshing = false
                    }
                }.start()
            }
            addView(webView)
        }

        rootContainer.addView(swipeRefresh)

        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, windowInsets ->
            val bars = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.ime()
            )
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        setContentView(rootContainer)
        webView.loadUrl("https://appassets.androidplatform.net/www/index.html")
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        capturePairingIntent(intent)
        if (webReady) {
            dispatchPendingPairingToJs()
        }
    }

    private fun capturePairingIntent(intent: Intent?) {
        val data = intent?.data ?: return
        if (data.scheme == "kairos" && data.host == "pair") {
            pendingPairingUri = data.toString()
        }
    }

    private fun dispatchPendingPairingToJs() {
        val uri = pendingPairingUri ?: return
        val escaped = JSONObject.quote(uri)
        webView.post {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('kairos-pair-uri', { detail: $escaped }));",
                null
            )
        }
    }

    private fun requestNotificationPermissionIfNeeded() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED
            ) {
                ActivityCompat.requestPermissions(
                    this,
                    arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                    42
                )
            }
        }
    }

    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        if (this::webView.isInitialized && webView.canGoBack()) {
            webView.goBack()
        } else {
            super.onBackPressed()
        }
    }
}

class KairosJsBridge(
    private val activity: AppCompatActivity,
    private val webView: WebView,
    private val store: LocalStore
) {
    private val context: Context = activity

    @JavascriptInterface
    fun getAppVersion(): String = BuildConfig.VERSION_NAME

    @JavascriptInterface
    fun consumePendingPairingUri(): String {
        val uri = MainActivity.pendingPairingUri ?: ""
        MainActivity.pendingPairingUri = null
        return uri
    }

    @JavascriptInterface
    fun getStatusJson(): String {
        val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        val batteryOk = pm.isIgnoringBatteryOptimizations(context.packageName)
        return JSONObject().apply {
            put("appVersion", BuildConfig.VERSION_NAME)
            put("trackingPaused", false)
            put("pendingLocalSessions", store.countPending())
            put("lastNativeSyncAt", store.getLastSyncIso() ?: JSONObject.NULL)
            put("androidUsageAccessGranted", UsageCollector.hasUsageStatsPermission(context))
            put("androidBatteryUnrestricted", batteryOk)
        }.toString()
    }

    @JavascriptInterface
    fun getSavedConfigJson(): String = store.loadRawConfigJson() ?: ""

    @JavascriptInterface
    fun saveConfigJson(json: String) {
        store.saveConfigJson(json)
        SyncEngine.ensurePeriodicSyncScheduled(context)
    }

    @JavascriptInterface
    fun clearConfig() {
        store.clearConfig()
    }

    @JavascriptInterface
    fun syncNow(): String {
        val result = SyncEngine.collectAndSync(context)
        return result.message
    }

    @JavascriptInterface
    fun printPdf(jobName: String) {
        activity.runOnUiThread {
            val printManager = context.getSystemService(Context.PRINT_SERVICE) as? PrintManager
                ?: return@runOnUiThread
            val adapter = webView.createPrintDocumentAdapter(jobName.ifBlank { "Kairos-Rapport" })
            printManager.print(
                jobName.ifBlank { "Kairos-Rapport" },
                adapter,
                PrintAttributes.Builder().build()
            )
        }
    }

    @JavascriptInterface
    fun exportFile(filename: String, content: String, mimeType: String): String {
        return try {
            val safeName = filename.replace(Regex("[^a-zA-Z0-9._-]"), "_")
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                val values = ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                    put(MediaStore.Downloads.MIME_TYPE, mimeType)
                    put(MediaStore.Downloads.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/Kairos")
                }
                val resolver = context.contentResolver
                val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: return "Erreur lors de la création du fichier."
                resolver.openOutputStream(uri)?.use { out ->
                    out.write(content.toByteArray(Charsets.UTF_8))
                }
                "Enregistré dans Téléchargements/Kairos/$safeName"
            } else {
                val dir = File(
                    Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                    "Kairos"
                ).apply { mkdirs() }
                val file = File(dir, safeName)
                file.writeText(content, Charsets.UTF_8)
                "Enregistré dans Téléchargements/Kairos/$safeName"
            }
        } catch (e: Exception) {
            "Erreur export : ${e.message}"
        }
    }

    @JavascriptInterface
    fun openUsageAccessSettings() {
        val intent = Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
    }

    @JavascriptInterface
    fun openBatteryOptimizationSettings() {
        val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
            data = Uri.parse("package:${context.packageName}")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        try {
            context.startActivity(intent)
        } catch (_: Exception) {
            val fallback = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(fallback)
        }
    }

    @JavascriptInterface
    fun checkUpdateJson(): String = AppUpdater.checkLatestJson()

    @JavascriptInterface
    fun installUpdate(downloadUrl: String) {
        AppUpdater.downloadAndPromptInstall(context, downloadUrl)
    }

    @JavascriptInterface
    fun scheduleDailyRecap(enabled: Boolean, timeHm: String) {
        DailyRecapHelper.schedule(context, enabled, timeHm)
    }

    @JavascriptInterface
    fun showTestNotification(title: String, body: String) {
        DailyRecapHelper.showNotification(context, title, body)
    }
}
