package com.multicheview.android

import android.content.Context
import android.net.Uri
import android.webkit.WebResourceResponse
import java.io.File
import java.io.FileInputStream
import java.io.InputStream

// Serves https://appassets.androidplatform.net/<path> from the APK's assets, and /userdata/<file> from the app's data folder
// (a background photo the user picked). Pieces and photos never change inside one APK, so the WebView may keep them.
class LocalAssets(private val ctx: Context, private val dataDir: File) {
    companion object {
        const val HOST = "appassets.androidplatform.net"
        private val MIME = mapOf(
            "html" to "text/html", "js" to "text/javascript", "css" to "text/css", "json" to "application/json",
            "svg" to "image/svg+xml", "png" to "image/png", "jpg" to "image/jpeg", "jpeg" to "image/jpeg", "webp" to "image/webp",
            "tsv" to "text/tab-separated-values", "txt" to "text/plain", "mp3" to "audio/mpeg", "ogg" to "audio/ogg",
            "wav" to "audio/wav", "woff2" to "font/woff2", "pdf" to "application/pdf",
        )
        private val SAFE = Regex("^[A-Za-z0-9_./-]+$")
    }

    fun open(uri: Uri): WebResourceResponse? {
        var path = (uri.path ?: "/").trimStart('/').ifEmpty { "review.html" }
        if (path == "api/background") {                                     // a photo the user picked (same address as on the desktop)
            val id = uri.getQueryParameter("id") ?: "0"
            path = when {
                id == "0" -> "userdata/background.jpg"
                Regex("^[a-z0-9]{1,16}$").matches(id) -> "userdata/custom-backgrounds/$id.jpg"
                else -> return notFound()
            }
        }
        if (!SAFE.matches(path) || path.contains("..")) return notFound()
        val ext = path.substringAfterLast('.', "").lowercase()
        val mime = MIME[ext] ?: "application/octet-stream"
        // a piece set the user added lives in the data folder and wins over a bundled one of the same name
        val own = if (path.startsWith("pieces/")) File(dataDir, path).takeIf { it.isFile } else null
        val stream: InputStream = try {
            when {
                own != null -> FileInputStream(own)
                path.startsWith("userdata/") -> FileInputStream(File(dataDir, path.removePrefix("userdata/")))
                else -> ctx.assets.open(path)
            }
        } catch (_: Exception) {
            return notFound()
        }
        // the page addresses images with ?v=<version>, so those may be kept; the page itself and the user's files may change
        val versioned = uri.getQueryParameter("v") != null
        val cache = if (path == "review.html" || path.startsWith("userdata/") || (own != null && !versioned)) "no-cache" else "max-age=31536000, immutable"
        return WebResourceResponse(mime, if (mime.startsWith("text/") || ext == "json" || ext == "svg") "utf-8" else null,
            200, "OK", mapOf("Cache-Control" to cache, "Access-Control-Allow-Origin" to "*"), stream)
    }

    private fun notFound() = WebResourceResponse("text/plain", "utf-8", 404, "Not Found", emptyMap(), "".byteInputStream())
}
