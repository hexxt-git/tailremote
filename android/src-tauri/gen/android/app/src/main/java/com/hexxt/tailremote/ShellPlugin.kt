package com.hexxt.tailremote

import android.app.Activity
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Uri
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import java.net.InetAddress

@InvokeArg
class ShellConfig {
  var fullscreen: Boolean = true
  var keepAwake: Boolean = true
  var rotation: String = "auto"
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
  }
}
