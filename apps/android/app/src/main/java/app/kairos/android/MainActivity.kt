package app.kairos.android

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat
import org.json.JSONObject

class MainActivity : AppCompatActivity() {
    private lateinit var webView: WebView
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

        store = LocalStore(this)
        SyncEngine.ensurePeriodicSyncScheduled(this)
        DailyRecapHelper.ensureChannel(this)
        requestNotificationPermissionIfNeeded()

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this).apply {
            fitsSystemWindows = true
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            setBackgroundColor(0xFF070A12.toInt())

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

            addJavascriptInterface(KairosJsBridge(this@MainActivity, store), "KairosAndroid")
        }

        setContentView(webView)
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
    private val context: Context,
    private val store: LocalStore
) {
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
