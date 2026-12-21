package com.multicheview.android

import android.app.Activity
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.webkit.WebViewCompat
import java.util.Locale
import java.io.File

// The whole app is the same page as on the desktop (review.html), shown in one WebView. The page, pieces and photos come from
// the APK's assets through a fake https address, so the page behaves like a normal website (storage, fetch, CORS) without a
// server. Stockfish and the data files are reached through two small bridges (EngineBridge, StoreBridge).
class MainActivity : Activity() {
    companion object {
        const val MIN_WEBVIEW = 90
        const val DARK = 0xFF151517.toInt()            // the page's surface in its dark and light themes (ui/styles.css --panel)
        const val LIGHT = 0xFFFAFAFA.toInt()
    }

    private lateinit var web: WebView
    private lateinit var root: FrameLayout
    private lateinit var engine: EngineBridge
    private val updater by lazy { UpdateBridge(this) }
    var inFront = false; private set

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        if (webViewMajor() in 1 until MIN_WEBVIEW) { showUpdateWebView(); return }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        web = WebView(this)
        web.defaultFocusHighlightEnabled = false       // else Enter on a keyboard lays Android's pale focus veil over the whole page
        root = FrameLayout(this).apply { addView(web) }
        setContentView(root)
        setLook((resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES)
        // From Android 15 the window always reaches under the phone's bars (and the keyboard): keep the page between them.
        if (Build.VERSION.SDK_INT >= 35) root.setOnApplyWindowInsetsListener { v, all ->
            val i = all.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
            v.setPadding(i.left, i.top, i.right, i.bottom)
            WindowInsets.CONSUMED
        }

        val dataDir = File(filesDir, "data").apply { mkdirs() }
        val assets = LocalAssets(this, dataDir)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mediaPlaybackRequiresUserGesture = false
            textZoom = 100                         // the system font size setting must not break the board layout
            setSupportZoom(false)
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                if (request.url.host == LocalAssets.HOST) assets.open(request.url) else null

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == LocalAssets.HOST) return false
                openExternal(request.url)              // chess.com, lichess and other links open in the browser
                return true
            }
        }
        engine = EngineBridge(this, web)
        web.addJavascriptInterface(engine, "MCEngine")
        web.addJavascriptInterface(StoreBridge(dataDir), "MCStore")
        web.addJavascriptInterface(AppBridge(this), "MCApp")
        web.addJavascriptInterface(updater, "MCUpdate")
        web.loadUrl("https://${LocalAssets.HOST}/review.html")
    }

    // The page needs a WebView from 2021 or later (Chrome 90+). Android 9 phones get new ones from Google Play
    // ("Android System WebView", up to version 138); a phone that never updated it still has the 2018 one, which cannot show the page.
    private fun webViewMajor(): Int = try {
        WebViewCompat.getCurrentWebViewPackage(this)?.versionName?.substringBefore('.')?.toIntOrNull() ?: 0
    } catch (_: Exception) { 0 }

    private fun showUpdateWebView() {
        val lang = Locale.getDefault().language
        val (text, button) = when (lang) {
            "uz" -> "MultiCheview ishlashi uchun telefondagi “Android System WebView” yangilanishi kerak. Uni Google Play'dan yangilang va ilovani qayta oching." to "Google Play'da ochish"
            "ru" -> "Для работы MultiCheview нужно обновить «Android System WebView» на телефоне. Обновите его в Google Play и откройте приложение снова." to "Открыть Google Play"
            "fr" -> "MultiCheview a besoin d’une version plus récente d’« Android System WebView » sur ce téléphone. Mettez-la à jour depuis Google Play, puis rouvrez l’application." to "Ouvrir Google Play"
            "de" -> "MultiCheview braucht auf diesem Handy eine neuere „Android System WebView“. Aktualisiere sie in Google Play und öffne die App erneut." to "Google Play öffnen"
            "zh" -> "MultiCheview 需要更新此手机上的“Android System WebView”。请在 Google Play 中更新，然后重新打开应用。" to "打开 Google Play"
            "ar" -> "يحتاج MultiCheview إلى إصدار أحدث من «Android System WebView» على هذا الهاتف. حدّثه من Google Play ثم افتح التطبيق مجددًا." to "افتح Google Play"
            "es" -> "MultiCheview necesita una versión más reciente de «Android System WebView» en este móvil. Actualízala en Google Play y vuelve a abrir la aplicación." to "Abrir Google Play"
            else -> "MultiCheview needs a newer “Android System WebView” on this phone. Update it from Google Play, then open the app again." to "Open Google Play"
        }
        val pad = (24 * resources.displayMetrics.density).toInt()
        val box = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setPadding(pad, pad, pad, pad); setBackgroundColor(DARK)
        }
        box.addView(TextView(this).apply { this.text = text; textSize = 18f; setTextColor(0xFFFFFFFF.toInt()); gravity = Gravity.CENTER })
        box.addView(Button(this).apply {
            this.text = button
            setOnClickListener {
                try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=com.google.android.webview"))) }
                catch (_: Exception) { openExternal(Uri.parse("https://play.google.com/store/apps/details?id=com.google.android.webview")) }
            }
        }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = pad })
        setContentView(box)
    }

    @Suppress("DEPRECATION")
    fun setLook(dark: Boolean) {
        val c = if (dark) DARK else LIGHT
        root.setBackgroundColor(c); web.setBackgroundColor(c)
        window.statusBarColor = c; window.navigationBarColor = c
        val icons = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR or View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR        // dark icons on a light bar
        window.decorView.run { systemUiVisibility = if (dark) systemUiVisibility and icons.inv() else systemUiVisibility or icons }
    }

    // while an update downloads (separate from the page's own "Keep the screen on")
    fun keepScreenOn(on: Boolean) { runOnUiThread { root.keepScreenOn = on } }

    fun setTextZoom(pct: Int) { if (::web.isInitialized) web.settings.textZoom = pct }

    // dark mode switched on the phone: the page's "System" theme follows it
    override fun onConfigurationChanged(newConfig: Configuration) {
        super.onConfigurationChanged(newConfig)
        if (::web.isInitialized) web.evaluateJavascript("window.mcThemeChanged && mcThemeChanged()", null)
    }

    fun openExternal(uri: Uri) {
        try { startActivity(Intent(Intent.ACTION_VIEW, uri)) } catch (_: Exception) {}
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        @Suppress("DEPRECATION")
        if (!::web.isInitialized) { super.onBackPressed(); return }
        // the page decides first (close a dialog, leave a review); only when it has nothing to close does the app go back
        web.evaluateJavascript("window.mcBack ? String(mcBack()) : 'false'") { r ->
            if (r != "\"true\"") {
                @Suppress("DEPRECATION")
                super.onBackPressed()
            }
        }
    }

    override fun onPause() { inFront = false; if (::web.isInitialized) web.onPause(); super.onPause() }   // stops drawing and animations, not timers: a review keeps going
    override fun onResume() { super.onResume(); inFront = true; if (::web.isInitialized) { web.onResume(); updater.onResume() } }

    override fun onDestroy() {
        if (::engine.isInitialized) engine.close()
        if (::web.isInitialized) web.destroy()
        super.onDestroy()
    }
}
