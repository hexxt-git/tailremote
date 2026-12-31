package com.hexxt.tailremote

import android.app.Activity
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.Log
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import com.google.android.gms.common.moduleinstall.InstallStatusListener
import com.google.android.gms.common.moduleinstall.ModuleInstall
import com.google.android.gms.common.moduleinstall.ModuleInstallRequest
import com.google.android.gms.common.moduleinstall.ModuleInstallStatusUpdate.InstallState
import com.google.mlkit.common.MlKitException
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanner
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import java.net.InetAddress

@InvokeArg
class ShellConfig {
  var fullscreen: Boolean = true
  var keepAwake: Boolean = true
  var rotation: String = "auto"
  var theme: String = "auto"
  var origins: List<String> = emptyList()
}

@TauriPlugin
class ShellPlugin(private val activity: Activity) : Plugin(activity) {
  @Command
  fun configure(invoke: Invoke) {
    val config = invoke.parseArgs(ShellConfig::class.java)
    activity.runOnUiThread {
      (activity as MainActivity).configure(config)
      invoke.resolve(JSObject())
    }
  }

  @Command
  fun network(invoke: Invoke) {
    val manager = activity.getSystemService(ConnectivityManager::class.java)
    val addresses = manager.getLinkProperties(manager.activeNetwork)?.linkAddresses.orEmpty()
    invoke.resolve(JSObject().apply {
      put("vpn", addresses.any { isTailscale(it.address) })
      put("tailscale", activity.packageManager.getLaunchIntentForPackage(TAILSCALE) != null)
    })
  }

  @Command
  fun openTailscale(invoke: Invoke) {
    val installed = activity.packageManager.getLaunchIntentForPackage(TAILSCALE)
    val targets = listOfNotNull(
      installed,
      Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$TAILSCALE")),
      Intent(Intent.ACTION_VIEW, Uri.parse("https://tailscale.com/download/android"))
    )
    targets.any { runCatching { activity.startActivity(it) }.isSuccess }
    invoke.resolve(JSObject())
  }

  /** Another VPN app can hold Android's only VPN slot, so look for Tailscale's own address range. */
  private fun isTailscale(address: InetAddress): Boolean {
    val bytes = address.address.map { it.toInt() and 0xff }
    return if (bytes.size == 4) bytes[0] == 100 && bytes[1] in 64..127
    else bytes.take(6) == listOf(0xfd, 0x7a, 0x11, 0x5c, 0xa1, 0xe0)
  }

  /** Google Play services shows the camera, so the app needs no camera permission. No `text` means cancelled. */
  @Command
  fun scan(invoke: Invoke) {
    // Tauri hides what a command throws in release builds.
    runCatching { startScan(invoke) }.onFailure { fail(invoke, it) }
  }

  private fun startScan(invoke: Invoke) {
    val options = GmsBarcodeScannerOptions.Builder()
      .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
      .enableAutoZoom()
      .build()
    val scanner = GmsBarcodeScanning.getClient(activity, options)
    withScannerModule(scanner, { fail(invoke, it) }) {
      scanner.startScan()
        .addOnSuccessListener { code -> invoke.resolve(JSObject().apply { put("text", code.rawValue.orEmpty()) }) }
        .addOnCanceledListener { invoke.resolve(JSObject()) }
        .addOnFailureListener { fail(invoke, it) }
    }
  }

  private fun fail(invoke: Invoke, reason: Throwable) {
    Log.w("TailRemote", "QR scanner", reason)
    when ((reason as? MlKitException)?.errorCode) {
      MlKitException.CODE_SCANNER_CANCELLED -> invoke.resolve(JSObject())
      MlKitException.CODE_SCANNER_CAMERA_PERMISSION_NOT_GRANTED -> invoke.reject("no camera access", "camera")
      else -> invoke.reject(reason.message ?: "unavailable")
    }
  }

  /** The camera permission belongs to Play services, and Android stops asking once it was refused. */
  @Command
  fun openScannerSettings(invoke: Invoke) {
    val details = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$PLAY_SERVICES"))
    runCatching { activity.startActivity(details) }
    invoke.resolve(JSObject())
  }

  /** Play services downloads the scanner on first use, and scanning before that is done just fails. */
  private fun withScannerModule(scanner: GmsBarcodeScanner, onFailure: (Throwable) -> Unit, onReady: () -> Unit) {
    val modules = ModuleInstall.getClient(activity)
    val main = Handler(Looper.getMainLooper())
    var done = false
    fun finish(then: () -> Unit) {
      if (done) return
      done = true
      main.removeCallbacksAndMessages(null)
      then()
    }
    val listener = object : InstallStatusListener {
      override fun onInstallStatusUpdated(update: com.google.android.gms.common.moduleinstall.ModuleInstallStatusUpdate) {
        when (update.installState) {
          InstallState.STATE_COMPLETED -> finish(onReady)
          InstallState.STATE_FAILED, InstallState.STATE_CANCELED ->
            finish { onFailure(IllegalStateException("module error ${update.errorCode}")) }
          else -> return
        }
        modules.unregisterListener(this)
      }
    }
    val request = ModuleInstallRequest.newBuilder().addApi(scanner).setListener(listener).build()
    main.postDelayed({
      modules.unregisterListener(listener)
      finish { onFailure(IllegalStateException("module download timed out")) }
    }, MODULE_TIMEOUT_MS)
    modules.installModules(request)
      .addOnSuccessListener {
        if (!it.areModulesAlreadyInstalled()) return@addOnSuccessListener
        modules.unregisterListener(listener)
        finish(onReady)
      }
      .addOnFailureListener { finish { onFailure(it) } }
  }

  /** Text shared to the app and the session to reopen, each handed over once. */
  @Command
  fun takePending(invoke: Invoke) {
    val main = activity as MainActivity
    invoke.resolve(JSObject().apply {
      put("text", main.takeShared())
      put("resume", main.takeResume())
    })
  }

  private companion object {
    const val TAILSCALE = "com.tailscale.ipn"
    const val PLAY_SERVICES = "com.google.android.gms"
    const val MODULE_TIMEOUT_MS = 60_000L
  }
}
