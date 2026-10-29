package app.multichess.android

import android.app.ActivityManager
import android.content.Context
import android.net.Uri
import android.os.Build
import android.webkit.JavascriptInterface
import org.json.JSONObject

// Small things the page needs from the phone: what the device can do (to size the engine and pick the light effects),
// opening links in the browser, and the app version.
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
}
