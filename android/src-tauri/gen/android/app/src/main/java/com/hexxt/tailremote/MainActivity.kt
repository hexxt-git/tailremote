package com.hexxt.tailremote

import android.app.DownloadManager
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.View
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.WebView
import android.widget.FrameLayout
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsCompat.Type
import androidx.core.view.WindowInsetsControllerCompat
import androidx.lifecycle.Lifecycle

class MainActivity : TauriActivity() {
  private lateinit var webView: WebView
  private lateinit var container: FrameLayout
  private val prefs by lazy { getSharedPreferences("shell", MODE_PRIVATE) }

  @Volatile private var origins = emptySet<String>()
  private var fullscreen = true
  private var keepAwake = true
  private var rotation = "auto"
  @Volatile private var theme = "auto"

  private var inViewer = false
  private var live = false
  private var lastBackAt = 0L
  private var shared: String? = null
  private var resume: String? = null

  private val back = object : OnBackPressedCallback(true) {
    override fun handleOnBackPressed() = goBack()
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    // Tauri's webview belongs to the first activity of a process, so a rebuilt one needs a new process.
    if (created) {
      readShared(intent)
      restart(savedInstanceState?.getString(RESUME))
    }
    created = true
    origins = prefs.getStringSet("origins", null).orEmpty().toSet()
    fullscreen = prefs.getBoolean("fullscreen", true)
    keepAwake = prefs.getBoolean("keepAwake", true)
    rotation = prefs.getString("rotation", null) ?: "auto"
    theme = prefs.getString("theme", null) ?: "auto"
    enableEdgeToEdge(SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT))
    window.attributes = window.attributes.apply {
      layoutInDisplayCutoutMode =
        if (Build.VERSION.SDK_INT >= 30) WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
        else WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
    }
    if (savedInstanceState != null) resume = savedInstanceState.getString(RESUME)
    else if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0) {
      readShared(intent)
      if (shared == null) shared = intent.getStringExtra(SHARED)
      resume = intent.getStringExtra(RESUME)
    }
    super.onCreate(savedInstanceState)
  }

  override fun onSaveInstanceState(outState: Bundle) {
    super.onSaveInstanceState(outState)
    outState.putString(RESUME, currentViewer())
  }

  private fun currentViewer() = if (inViewer && ::webView.isInitialized) webView.url else resume

  /** Starts over in a fresh process. In the background Android rebuilds the app from its saved state instead. */
  private fun restart(viewer: String?) {
    val now = System.currentTimeMillis()
    val looping = now - prefs.getLong("restartedAt", 0) < 15_000
    prefs.edit().putLong("restartedAt", now).commit()
    if (!created || lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED) || !::webView.isInitialized) {
      startActivity(
        Intent.makeRestartActivityTask(componentName)
          .putExtra(RESUME, viewer.takeUnless { looping })
          .putExtra(SHARED, shared)
      )
    }
    Runtime.getRuntime().exit(0)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    readShared(intent)
    if (shared != null && ::webView.isInitialized) {
      if (inViewer) webView.loadUrl(LAUNCHER_URL)
      else webView.evaluateJavascript("window.launcher?.shared()", null)
    }
  }

  private fun readShared(intent: Intent) {
    if (intent.action == Intent.ACTION_SEND) shared = intent.getStringExtra(Intent.EXTRA_TEXT)
  }

  fun takeShared(): String? = shared.also { shared = null }

  /** The session to reopen after Android stopped the app, handed over once. */
  fun takeResume(): String? = resume.also { resume = null }

  /** Tauri passes its webview here once its own clients are attached. */
  override fun setContentView(view: View?) {
    val web = view as? WebView ?: return super.setContentView(view)
    webView = web
    web.webViewClient = ViewerClient(
      web.webViewClient, this, ::isKnown, { theme }, ::onPage,
      onLive = { showing -> runOnUiThread { live = showing; applyWindow() } },
      onRendererGone = { restart(currentViewer()) }
    )
    web.overScrollMode = View.OVER_SCROLL_NEVER
    web.setDownloadListener { url, _, disposition, mime, _ -> download(url, disposition, mime) }
    container = FrameLayout(this).apply {
      addView(web, FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT))
      addOnLayoutChangeListener { _, _, _, _, _, _, _, _, _ -> updateGestureExclusion() }
    }
    ViewCompat.setOnApplyWindowInsetsListener(container, ::applyInsets)
    super.setContentView(container)
    applyWindow()
  }

  /**
   * The container absorbs system bars and the keyboard, so the page simply gets smaller.
   * In full screen the camera cutout is left to the page's safe-area insets.
   */
  private fun applyInsets(view: View, insets: WindowInsetsCompat): WindowInsetsCompat {
    val bars = insets.getInsets(Type.systemBars())
    val cutout = insets.getInsets(Type.displayCutout())
    val safe = if (fullscreen) bars else Insets.max(bars, cutout)
    view.setPadding(safe.left, safe.top, safe.right, maxOf(safe.bottom, insets.getInsets(Type.ime()).bottom))
    return WindowInsetsCompat.Builder(insets)
      .setInsets(Type.systemBars(), Insets.NONE)
      .setInsets(Type.ime(), Insets.NONE)
      .apply { if (!fullscreen) setInsets(Type.displayCutout(), Insets.NONE).setDisplayCutout(null) }
      .build()
  }

  fun configure(config: ShellConfig) {
    origins = config.origins.toSet()
    fullscreen = config.fullscreen
    keepAwake = config.keepAwake
    rotation = config.rotation
    theme = config.theme
    prefs.edit()
      .putStringSet("origins", origins)
      .putBoolean("fullscreen", fullscreen)
      .putBoolean("keepAwake", keepAwake)
      .putString("rotation", rotation)
      .putString("theme", theme)
      .apply()
    applyWindow()
  }

  private fun isLight() = when (theme) {
    "light" -> true
    "dark" -> false
    else -> resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK != Configuration.UI_MODE_NIGHT_YES
  }

  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    if (::container.isInitialized) applyWindow()
  }

  private fun applyWindow() {
    val bars = WindowCompat.getInsetsController(window, container)
    bars.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    if (fullscreen) bars.hide(Type.systemBars()) else bars.show(Type.systemBars())
    bars.isAppearanceLightStatusBars = isLight()
    bars.isAppearanceLightNavigationBars = isLight()
    container.setBackgroundColor(if (isLight()) LIGHT_BACKGROUND else DARK_BACKGROUND)
    if (inViewer && live && keepAwake) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    requestedOrientation = when {
      !inViewer -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
      rotation == "landscape" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
      rotation == "portrait" -> ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
      else -> ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
    }
    updateGestureExclusion()
    ViewCompat.requestApplyInsets(container)
  }

  /** Keeps edge swipes for the remote pointer. Android only honours this while the bars are hidden. */
  private fun updateGestureExclusion() {
    container.systemGestureExclusionRects =
      if (inViewer && fullscreen) listOf(Rect(0, 0, container.width, container.height)) else emptyList()
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus && ::container.isInitialized) applyWindow()
  }

  private fun isKnown(url: Uri) = url.scheme == "https" && "https://${url.encodedAuthority}" in origins

  private fun onPage(viewer: Boolean) {
    inViewer = viewer
    live = false
    lastBackAt = 0
    // The viewer sizes its own controls, so the system font size only applies to the launcher.
    webView.settings.textZoom = if (viewer) 100 else (resources.configuration.fontScale * 100).toInt()
    // Re-added on every page so it stays ahead of Tauri's own back handler.
    back.remove()
    onBackPressedDispatcher.addCallback(this, back)
    applyWindow()
  }

  private fun goBack() {
    val handler = if (inViewer) "Boolean(window.__trBack?.())" else "Boolean(window.launcher?.back())"
    var answered = false
    fun answer(handled: Boolean) {
      if (answered) return
      answered = true
      if (!handled) leave()
    }
    webView.evaluateJavascript(handler) { answer(it == "true") }
    // A hung page never answers.
    Handler(Looper.getMainLooper()).postDelayed({ answer(false) }, 700)
  }

  private fun leave() {
    if (!inViewer) {
      moveTaskToBack(true)
      return
    }
    val now = SystemClock.elapsedRealtime()
    if (now - lastBackAt < 2500) webView.loadUrl(LAUNCHER_URL)
    else Toast.makeText(this, R.string.back_again, Toast.LENGTH_SHORT).show()
    lastBackAt = now
  }

  private fun download(url: String, disposition: String?, mime: String?) {
    val uri = Uri.parse(url)
    if (!isKnown(uri)) return
    val (name, type) = downloadFile(url, disposition, mime)
    val request = DownloadManager.Request(uri)
      .setTitle(name)
      .setMimeType(type)
      .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
      .setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name)
    CookieManager.getInstance().getCookie(url)?.let { request.addRequestHeader("Cookie", it) }
    val started = runCatching { getSystemService(DownloadManager::class.java).enqueue(request) }.isSuccess
    val message = if (started) getString(R.string.downloading, name) else getString(R.string.download_failed)
    Toast.makeText(this, message, Toast.LENGTH_SHORT).show()
  }

  private companion object {
    var created = false
    const val RESUME = "resume"
    const val SHARED = "shared"
    val LIGHT_BACKGROUND = Color.rgb(244, 244, 245)
    val DARK_BACKGROUND = Color.rgb(9, 9, 11)
  }
}
