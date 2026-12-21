package com.multicheview.android

import android.app.ActivityManager
import android.content.Context
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.view.WindowManager
import android.webkit.JavascriptInterface
import org.json.JSONObject

// Small things the page needs from the phone: what the device can do (to size the engine and pick the light effects),
// opening links in the browser, the app version, the phone's dark mode, keeping the screen on and the text size.
class AppBridge(private val activity: MainActivity) {
    @JavascriptInterface
    fun device(): String {
        val am = activity.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val mem = ActivityManager.MemoryInfo().also { am.getMemoryInfo(it) }
        return JSONObject()
            .put("cores", Runtime.getRuntime().availableProcessors())
            .put("ramMB", mem.totalMem / (1024 * 1024))
            .put("lowRam", am.isLowRamDevice)
            .put("abi", Build.SUPPORTED_ABIS.firstOrNull() ?: "")
            .put("sdk", Build.VERSION.SDK_INT)
            .put("model", Build.MANUFACTURER + " " + Build.MODEL)
            .put("version", BuildConfig.VERSION_NAME)
            .toString()
    }

    @JavascriptInterface
    fun openUrl(url: String) {
        if (url.startsWith("https://") || url.startsWith("http://")) activity.runOnUiThread { activity.openExternal(Uri.parse(url)) }
    }

    // "1" when the phone is in dark mode: the page's "System" theme follows it (prefers-color-scheme is not reliable in a WebView).
    @JavascriptInterface
    fun night(): String =
        if ((activity.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES) "1" else "0"

    // The page's theme, so the phone's own bars above and below it have the same colour and readable icons.
    @JavascriptInterface
    fun look(dark: Boolean) { activity.runOnUiThread { activity.setLook(dark) } }

    // The screen stays on while a game is played or a review runs (the "Keep the screen on" setting).
    @JavascriptInterface
    fun keepAwake(on: Boolean) {
        activity.runOnUiThread {
            if (on) activity.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            else activity.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
    }

    // The app's own text size setting (Small / Medium / Large), as a percent; kept in a safe range so the layout holds.
    @JavascriptInterface
    fun textZoom(pct: Int) {
        activity.runOnUiThread { activity.setTextZoom(pct.coerceIn(85, 120)) }
    }
}
