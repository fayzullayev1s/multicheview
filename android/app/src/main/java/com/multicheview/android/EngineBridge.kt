package com.multicheview.android

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONArray
import java.io.File
import java.io.OutputStreamWriter
import java.util.concurrent.Executors
import kotlin.concurrent.thread

// One Stockfish process, spoken to in plain UCI. The page sends commands with MCEngine.send(); Stockfish's output is handed back
// in batches (at most one call per frame) to window.__mcEngineLines(lines), so a fast search never floods the page thread.
// Stockfish runs at a lower priority ("nice") so the screen keeps priority over the analysis.
class EngineBridge(private val ctx: Context, private val web: WebView) {
    private val main = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()        // writes in order, never on the page thread
    private val exe = File(ctx.applicationInfo.nativeLibraryDir, "libstockfish.so")
    private val pending = ArrayList<String>()
    private var flushQueued = false
    @Volatile private var proc: Process? = null
    @Volatile private var writer: OutputStreamWriter? = null
    @Volatile private var generation = 0

    @JavascriptInterface
    fun start(): String = synchronized(this) {
        if (proc?.isAlive == true) return "ok"
        if (!exe.isFile) return "error: engine missing (${exe.path})"
        return try {
            val nice = File("/system/bin/nice")
            val cmd = if (nice.canExecute()) listOf(nice.path, "-n", "10", exe.path) else listOf(exe.path)
            val p = ProcessBuilder(cmd).redirectErrorStream(true).start()
            val gen = ++generation
            proc = p
            writer = OutputStreamWriter(p.outputStream)
            thread(name = "stockfish-out", isDaemon = true) {
                try {
                    p.inputStream.bufferedReader().forEachLine { push(it) }
                } catch (_: Exception) {}
                if (gen == generation) main.post { web.evaluateJavascript("window.__mcEngineExit && __mcEngineExit()", null) }
            }
            "ok"
        } catch (e: Exception) {
            "error: ${e.message}"
        }
    }

    @JavascriptInterface
    fun send(text: String) {
        io.execute {
            try {
                val w = writer ?: return@execute
                w.write(if (text.endsWith("\n")) text else text + "\n")
                w.flush()
            } catch (_: Exception) {}
        }
    }

    // a search that ignores "stop": end the process; the page is told through __mcEngineExit and starts a new one
    @JavascriptInterface
    fun kill() {
        try { proc?.destroy() } catch (_: Exception) {}
    }

    private fun push(line: String) {
        synchronized(pending) {
            pending.add(line)
            if (flushQueued) return
            flushQueued = true
        }
        main.postDelayed({
            val lines: List<String>
            synchronized(pending) { lines = ArrayList(pending); pending.clear(); flushQueued = false }
            web.evaluateJavascript("window.__mcEngineLines && __mcEngineLines(${JSONArray(lines)})", null)
        }, 12)
    }

    fun close() {
        generation++
        val p = proc ?: return
        try { writer?.apply { write("quit\n"); flush() } } catch (_: Exception) {}
        main.postDelayed({ try { p.destroy() } catch (_: Exception) {} }, 300)
        proc = null
    }
}
