package com.multicheview.android

import android.util.Base64
import android.webkit.JavascriptInterface
import org.json.JSONArray
import java.io.File

// The app's data files (settings, chess.com archives, reviews), as text files under filesDir/data. The page keeps the same
// folder layout as the desktop data folder. Writes go through a temporary file, so a crash never leaves half a review.
class StoreBridge(private val root: File) {
    private val safe = Regex("^[A-Za-z0-9_.@-]+(/[A-Za-z0-9_.@-]+)*$")

    private fun file(rel: String): File {
        require(safe.matches(rel) && !rel.split('/').contains("..")) { "bad path" }
        return File(root, rel)
    }

    @JavascriptInterface
    fun read(rel: String): String? = try { file(rel).takeIf { it.isFile }?.readText() } catch (_: Exception) { null }

    @JavascriptInterface
    fun write(rel: String, text: String): Boolean = try {
        val f = file(rel)
        f.parentFile?.mkdirs()
        val tmp = File(f.path + ".tmp")
        tmp.writeText(text)
        tmp.renameTo(f) || run { f.delete(); tmp.renameTo(f) }
    } catch (_: Exception) { false }

    // binary files (a background photo, a piece set the user added) arrive from the page as base64
    @JavascriptInterface
    fun writeBase64(rel: String, b64: String): Boolean = try {
        val f = file(rel)
        f.parentFile?.mkdirs()
        val tmp = File(f.path + ".tmp")
        tmp.writeBytes(Base64.decode(b64, Base64.DEFAULT))
        tmp.renameTo(f) || run { f.delete(); tmp.renameTo(f) }
    } catch (_: Exception) { false }

    @JavascriptInterface
    fun remove(rel: String): Boolean = try { file(rel).let { if (it.isDirectory) it.deleteRecursively() else it.delete() } } catch (_: Exception) { false }

    @JavascriptInterface
    fun list(rel: String): String = try {
        JSONArray((if (rel.isEmpty()) root else file(rel)).list()?.sorted() ?: emptyList<String>()).toString()
    } catch (_: Exception) { "[]" }

    @JavascriptInterface
    fun size(rel: String): Long = try { (if (rel.isEmpty()) root else file(rel)).walk().filter { it.isFile }.sumOf { it.length() } } catch (_: Exception) { 0 }

    @JavascriptInterface
    fun mtime(rel: String): Long = try { file(rel).lastModified() } catch (_: Exception) { 0 }
}
