package com.hexxt.tailremote

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import java.io.ByteArrayInputStream
import java.io.FileNotFoundException

const val LAUNCHER_URL = "https://tauri.localhost/"

/**
 * Serves the viewer's files from the APK at each saved computer's own address, so the
 * page stays same-origin with that computer's API and only `/api` uses the network.
 * Everything else goes to Tauri's own client.
 */
class ViewerClient(
  private val inner: WebViewClient,
  private val context: Context,
  private val isKnown: (Uri) -> Boolean,
  private val theme: () -> String,
  private val onPage: (viewer: Boolean) -> Unit,
  private val onLive: (Boolean) -> Unit,
  private val onRendererGone: () -> Unit
) : WebViewClient() {
  private val clipboard = ClipboardBridge(context)
  private val haptics = Haptics(context)

  /** The saved computer whose viewer is on screen. */
  @Volatile private var viewerAuthority: String? = null

  override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
    if (!isKnown(request.url)) return inner.shouldInterceptRequest(view, request)
    val path = request.url.path.orEmpty()
    if (request.method != "GET" || path.startsWith("/api/")) return null
    if (path == SESSION_SIGNAL) {
      onLive(request.url.getQueryParameter("live") == "1")
      return response(200, "OK", "text/plain", ByteArray(0))
    }
    if (path == HAPTIC_SIGNAL) {
      haptics.play(request.url.getQueryParameter("kind"), request.url.getQueryParameter("strength"))
      return response(200, "OK", "text/plain", ByteArray(0))
    }
    if (path.startsWith(ClipboardBridge.PATH)) {
      if (request.url.encodedAuthority != viewerAuthority) return response(403, "Forbidden", "text/plain", ByteArray(0))
      return clipboard.answer(request)
    }
    return bundled(path)
  }

  private fun bundled(path: String): WebResourceResponse {
    val file = if (path.isEmpty() || path == "/" || path.startsWith("/display/")) "index.html" else path.drop(1)
    val mime = MIME[file.substringAfterLast('.', "")]
    val allowed = !file.contains("..") && (!file.contains('/') || file.startsWith("i18n/"))
    if (mime == null || !allowed) return response(404, "Not Found", "text/plain", ByteArray(0))
    return try {
      val body = context.assets.open("viewer/$file").use { it.readBytes() }
      response(200, "OK", mime, if (file == "index.html") withAppFlags(body) else body)
    } catch (_: FileNotFoundException) {
      response(404, "Not Found", "text/plain", ByteArray(0))
    }
  }

  private fun withAppFlags(html: ByteArray): ByteArray {
    val chosen = theme().takeIf { it == "light" || it == "dark" }?.let { ",theme:'$it'" }.orEmpty()
    val flags = "<script>window.__trApp={home:'$LAUNCHER_URL',clipboard:true,haptics:true$chosen};window.__TAILREMOTE_I18N_BASE__='/i18n'</script>"
    return html.decodeToString().replaceFirst("<script", "$flags<script").encodeToByteArray()
  }

  private fun response(status: Int, reason: String, mime: String, body: ByteArray) = WebResourceResponse(
    mime, "utf-8", status, reason,
    mapOf("Cache-Control" to "no-store", "X-Content-Type-Options" to "nosniff"),
    ByteArrayInputStream(body)
  )

  override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
    val url = request.url
    if (isKnown(url) || url.toString().startsWith(LAUNCHER_URL)) return inner.shouldOverrideUrlLoading(view, request)
    if (request.isForMainFrame && (url.scheme == "https" || url.scheme == "http")) {
      runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, url)) }
    }
    return true
  }

  override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
    val page = Uri.parse(url)
    // Under /api the Mac writes the page, so only the bundled viewer gets the clipboard.
    viewerAuthority = page.encodedAuthority.takeIf { isKnown(page) && !page.path.orEmpty().startsWith("/api/") }
    onPage(isKnown(page))
    inner.onPageStarted(view, url, favicon)
  }

  override fun onPageFinished(view: WebView, url: String) {
    inner.onPageFinished(view, url)
    if (url.startsWith(LAUNCHER_URL)) view.clearHistory()
  }

  /** Unhandled, this would take the whole app down. Android does it to reclaim memory. */
  override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
    onRendererGone()
    return true
  }

  override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) =
    inner.doUpdateVisitedHistory(view, url, isReload)

  override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) =
    inner.onReceivedError(view, request, error)

  private companion object {
    /** The viewer reports here whether a picture is showing. Never reaches the network. */
    const val SESSION_SIGNAL = "/app/session"
    const val HAPTIC_SIGNAL = "/app/haptic"
    val MIME = mapOf(
      "html" to "text/html",
      "js" to "text/javascript",
      "css" to "text/css",
      "json" to "application/json",
      "svg" to "image/svg+xml",
      "png" to "image/png",
      "webmanifest" to "application/manifest+json"
    )
  }
}
