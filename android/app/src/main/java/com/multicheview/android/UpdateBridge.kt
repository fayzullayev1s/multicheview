package com.multicheview.android

import android.content.ClipData
import android.content.Intent
import android.util.Base64
import android.webkit.JavascriptInterface
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

// In-app updates, the phone's side of updater.py. The page asks for the small feed file of this phone's CPU type, compares the
// versions, and gives back the name and SHA-512 of the APK to install. The address is fixed here: the page only picks a file name.
// Android itself asks the user to confirm, and refuses an APK that is not signed with the key of the installed one.
class UpdateBridge(private val activity: MainActivity) {
    private val dir = File(activity.cacheDir, "update")
    private val apkName = Regex("^(MultiCheview|MultiPawn)-[0-9.]+-android-(arm64|arm32)\\.apk$")      // MultiPawn: what 0.3 phones are given
    private val feedName = Regex("^latest-android-(arm64|arm32)\\.yml$")

    private class Failure(val code: String, message: String) : Exception(message)

    @Volatile private var feed = JSONObject().put("phase", "idle")
    @Volatile private var phase = "idle"             // idle | downloading | verifying | installing | confirm | error
    @Volatile private var done = 0L
    @Volatile private var total = 0L
    @Volatile private var error = ""
    @Volatile private var code = ""                  // "net" and "space" have a translated text in the page
    private var waiting: File? = null                // ready while the app was in the background: opened when it is back

    @JavascriptInterface
    fun check(name: String) {
        feed = JSONObject().put("phase", "busy")
        Thread {
            feed = try {
                require(feedName.matches(name)) { "bad feed name" }
                val c = connect(name, 0)
                try {
                    if (c.responseCode != 200) throw IOException("HTTP ${c.responseCode}")
                    JSONObject().put("phase", "done").put("text", c.inputStream.use { it.readBytes() }.toString(Charsets.UTF_8))
                } finally { c.disconnect() }
            } catch (e: Exception) { JSONObject().put("phase", "error").put("error", e.message ?: e.toString()) }
        }.start()
    }

    @JavascriptInterface
    fun feed(): String = feed.toString()

    @JavascriptInterface
    fun status(): String = JSONObject().put("phase", phase).put("done", done).put("total", total).put("error", error).put("code", code).toString()

    @JavascriptInterface
    @Synchronized
    fun install(name: String, sha512: String, size: Double) {
        if (phase == "downloading" || phase == "verifying" || phase == "installing") return
        done = 0; total = size.toLong(); error = ""; code = ""; phase = "downloading"
        Thread {
            activity.keepScreenOn(true)
            try {
                require(apkName.matches(name) && sha512.isNotEmpty() && total > 0) { "bad feed" }
                val apk = download(name, sha512)
                phase = "installing"
                activity.runOnUiThread { if (activity.inFront) open(apk) else waiting = apk }
            } catch (e: Exception) {
                code = (e as? Failure)?.code ?: ""; error = e.message ?: e.toString(); phase = "error"
            } finally { activity.keepScreenOn(false) }
        }.start()
    }

    // the installed version is the newest one: the downloaded APK (100 MB) is no longer needed
    @JavascriptInterface
    fun clean() { if (phase == "idle") dir.deleteRecursively() }

    fun onResume() { waiting?.let { waiting = null; open(it) } }

    private fun connect(name: String, from: Long) = (URL(BuildConfig.UPDATE_BASE + name).openConnection() as HttpURLConnection).apply {
        connectTimeout = 15000; readTimeout = 30000
        setRequestProperty("User-Agent", "MultiCheview/" + BuildConfig.VERSION_NAME)
        setRequestProperty("Accept-Encoding", "identity")
        if (from > 0) setRequestProperty("Range", "bytes=$from-")
    }

    private fun download(name: String, sha512: String): File {
        dir.mkdirs()
        val apk = File(dir, name)
        val part = File(dir, "$name.part")
        dir.listFiles()?.forEach { if (it != apk && it != part) it.delete() }
        // already here: the user closed Android's question, or Android restarted the app after "allow from this source"
        if (apk.isFile) { phase = "verifying"; if (hash(apk) == sha512) return apk; apk.delete(); phase = "downloading" }
        if (part.length() > total) part.delete()
        // the rest of the file, plus what Android needs to copy it and unpack Stockfish
        if (dir.usableSpace < total - part.length() + 2 * total) throw Failure("space", "not enough free space")

        var failures = 0
        while (part.length() < total) {
            val before = part.length()
            try { fetch(name, part) } catch (e: IOException) {
                if (dir.usableSpace < 1_000_000) throw Failure("space", "not enough free space")
                if (part.length() > before) failures = 0                                  // it moved on: a weak connection, not a dead one
                if (++failures >= 5) throw Failure("net", e.message ?: "no connection")
                Thread.sleep(2000)
            }
        }
        phase = "verifying"
        if (hash(part) != sha512) { part.delete(); throw IOException("the downloaded file is damaged (checksum mismatch)") }
        if (!part.renameTo(apk)) throw IOException("could not save the file")
        return apk
    }

    private fun fetch(name: String, part: File) {
        val c = connect(name, part.length())
        try {
            val more = c.responseCode == 206
            if (!more && c.responseCode != 200) throw IOException("HTTP ${c.responseCode}")
            done = if (more) part.length() else 0
            c.inputStream.use { from ->
                FileOutputStream(part, more).use { to ->
                    val buf = ByteArray(128 * 1024)
                    while (true) {
                        val n = from.read(buf)
                        if (n < 0) break
                        to.write(buf, 0, n)
                        done += n
                        if (done > total) { to.close(); part.delete(); throw IOException("the file is larger than announced") }
                    }
                }
            }
            if (part.length() < total) throw IOException("the connection was cut")
        } finally { c.disconnect() }
    }

    private fun hash(f: File): String {
        val md = MessageDigest.getInstance("SHA-512")
        f.inputStream().use { s -> val buf = ByteArray(1 shl 16); while (true) { val n = s.read(buf); if (n < 0) break; md.update(buf, 0, n) } }
        return Base64.encodeToString(md.digest(), Base64.NO_WRAP)
    }

    // Android's own installer: it asks to allow installs from MultiCheview the first time, then to confirm the update
    private fun open(apk: File) {
        try {
            val uri = FileProvider.getUriForFile(activity, activity.packageName + ".update", apk)
            activity.startActivity(Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION).apply { clipData = ClipData.newRawUri("", uri) })
            phase = "confirm"
        } catch (e: Exception) { error = e.message ?: e.toString(); phase = "error" }
    }
}
