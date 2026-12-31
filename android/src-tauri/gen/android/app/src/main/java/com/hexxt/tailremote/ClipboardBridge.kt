package com.hexxt.tailremote

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
import android.os.Environment
import android.provider.OpenableColumns
import android.webkit.CookieManager
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import androidx.core.content.FileProvider
import java.io.ByteArrayInputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread
import org.json.JSONArray
import org.json.JSONObject

/**
 * The phone's clipboard for the viewer page, because a WebView never lets a page read it.
 * Android shows a notice when an app reads a clip, so only `read` touches the content.
 * `info` looks at its description, which shows nothing.
 */
class ClipboardBridge(private val context: Context) {
  private val clipboard = context.getSystemService(ClipboardManager::class.java)
  private val resolver = context.contentResolver

  /** What the last `read` listed, for `item` to stream. */
  @Volatile private var listed = emptyList<Uri>()

  init {
    thread(name = "camera-cleanup") { deleteOldPhotos() }
  }

  fun answer(request: WebResourceRequest): WebResourceResponse {
    // A page can only add this header to requests for its own address.
    if (header(request, "X-TailRemote-App") == null) return status(403, "Forbidden")
    return when (request.url.path) {
      "$PATH/info" -> json { info() }
      "$PATH/read" -> json { read() }
      "$PATH/item" -> item(request.url.getQueryParameter("index")?.toIntOrNull() ?: -1)
      "$PATH/text" -> json { writeText(Uri.decode(header(request, "X-Clip-Text").orEmpty())) }
      "$PATH/image" -> json { writeImage(request.url) }
      else -> status(404, "Not Found")
    }
  }

  /** Android hides the clipboard from an app without focus, which looks the same as an empty one. */
  private fun info(): JSONObject {
    val description = clipboard.primaryClipDescription
    return JSONObject()
      .put("focused", (context as? Activity)?.hasWindowFocus() != false)
      .put("empty", description == null)
      .put("stamp", description?.timestamp ?: 0)
  }

  private fun read(): JSONObject {
    val result = info()
    val clip = clipboard.primaryClip ?: return result.put("empty", true)
    val items = (0 until clip.itemCount).map(clip::getItemAt)
    // Another app could point a file: address at this app's private storage.
    val files = items.mapNotNull { it.uri }.filter { it.scheme == "content" }.take(MAX_ITEMS)
    listed = files
    val declared = (0 until clip.description.mimeTypeCount).map(clip.description::getMimeType)
      .firstOrNull { !it.startsWith("text/") && !it.endsWith("/*") }
    return result
      .put("files", JSONArray(files.map { describe(it, declared) }))
      .put("text", items.mapNotNull { it.text ?: it.uri?.takeIf { uri -> uri.scheme != "content" } }.joinToString("\n"))
      .put("html", items.firstNotNullOfOrNull { it.htmlText }.orEmpty())
  }

  private fun describe(uri: Uri, declared: String?): JSONObject {
    val (name, size) = nameAndSize(uri)
    val type = runCatching { resolver.getType(uri) }.getOrNull() ?: declared ?: mimeOf(name) ?: OCTET_STREAM
    return JSONObject().put("name", name).put("type", type).put("size", size).put("tooBig", size > MAX_BYTES)
  }

  private fun nameAndSize(uri: Uri): Pair<String, Long> = runCatching {
    resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use {
      if (it.moveToFirst()) it.getString(0).orEmpty() to (if (it.isNull(1)) -1L else it.getLong(1)) else null
    }
  }.getOrNull() ?: ("" to -1L)

  private fun item(index: Int): WebResourceResponse {
    val uri = listed.getOrNull(index) ?: return status(404, "Not Found")
    return response(200, "OK", OCTET_STREAM, LazyStream(MAX_BYTES) {
      try {
        resolver.openInputStream(uri) ?: throw IOException("The copied file is gone.")
      } catch (error: SecurityException) {
        throw IOException(error)
      }
    })
  }

  private fun writeText(text: String): JSONObject {
    clipboard.setPrimaryClip(ClipData.newPlainText("TailRemote", text))
    return written()
  }

  /** Fetches an image the Mac offered and puts it on the clipboard. */
  private fun writeImage(url: Uri): JSONObject {
    val name = safeFileName(url.getQueryParameter("name").orEmpty())
    val type = mimeOf(name)?.takeIf { it.startsWith("image/") } ?: throw IOException("Not an image.")
    val token = Uri.encode(url.getQueryParameter("token").orEmpty())
    val address = "https://${url.encodedAuthority}/api/files/download?token=$token"
    val folder = File(context.cacheDir, "clipboard").apply { mkdirs() }
    val file = File(folder, "${System.currentTimeMillis()}-$name")
    val connection = URL(address).openConnection() as HttpURLConnection
    try {
      connection.instanceFollowRedirects = false
      connection.connectTimeout = 10_000
      connection.readTimeout = 20_000
      CookieManager.getInstance().getCookie(address)?.let { connection.setRequestProperty("Cookie", it) }
      if (connection.responseCode != 200) throw IOException("The image is no longer available.")
      LazyStream(MAX_BYTES) { connection.inputStream }.use { input -> file.outputStream().use { input.copyTo(it) } }
      val shared = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
      clipboard.setPrimaryClip(ClipData(name, arrayOf(type), ClipData.Item(shared)))
    } catch (error: Exception) {
      file.delete()
      throw error
    } finally {
      connection.disconnect()
    }
    folder.listFiles()?.filter { it != file }?.forEach { it.delete() }
    return written()
  }

  private fun written() = JSONObject()
    .put("ok", true)
    .put("stamp", clipboard.primaryClipDescription?.timestamp ?: System.currentTimeMillis())

  /** Photos taken for an upload stay in the app's own folder otherwise. */
  private fun deleteOldPhotos() {
    val dayAgo = System.currentTimeMillis() - 24 * 60 * 60 * 1000
    context.getExternalFilesDir(Environment.DIRECTORY_PICTURES)
      ?.listFiles { file -> file.name.startsWith("JPEG_") && file.lastModified() < dayAgo }
      ?.forEach { it.delete() }
  }

  private fun header(request: WebResourceRequest, name: String) =
    request.requestHeaders.entries.firstOrNull { it.key.equals(name, ignoreCase = true) }?.value

  private fun json(work: () -> JSONObject) = response(200, "OK", "application/json", LazyStream {
    val result = try {
      work()
    } catch (_: Exception) {
      JSONObject().put("failed", true)
    }
    ByteArrayInputStream(result.toString().toByteArray())
  })

  private fun status(code: Int, reason: String) = response(code, reason, "text/plain", ByteArrayInputStream(ByteArray(0)))

  private fun response(code: Int, reason: String, mime: String, body: InputStream) = WebResourceResponse(
    mime, "utf-8", code, reason, mapOf("Cache-Control" to "no-store", "X-Content-Type-Options" to "nosniff"), body
  )

  /** Opens on first read: WebView reads bodies off the one thread that answers all its requests. */
  private class LazyStream(private val limit: Long = Long.MAX_VALUE, open: () -> InputStream) : InputStream() {
    private val source = lazy(open)
    private var total = 0L

    override fun read(): Int = ByteArray(1).let { if (read(it, 0, 1) < 0) -1 else it[0].toInt() and 0xff }

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
      val count = source.value.read(buffer, offset, length)
      if (count > 0) total += count
      if (total > limit) throw IOException("Larger than $limit bytes.")
      return count
    }

    override fun close() {
      if (source.isInitialized()) source.value.close()
    }
  }

  companion object {
    const val PATH = "/app/clipboard"
    private const val MAX_BYTES = 64L * 1024 * 1024
    private const val MAX_ITEMS = 20
  }
}
