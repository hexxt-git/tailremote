package com.hexxt.tailremote

import android.content.Context
import android.os.Build
import android.os.VibrationEffect
import android.os.VibrationEffect.Composition.PRIMITIVE_TICK
import android.os.Vibrator
import android.util.Log

/** Short ticks. A web page can only choose how long the motor runs, which feels heavy on most phones. */
class Haptics(context: Context) {
  private val vibrator = context.getSystemService(Vibrator::class.java)
  private val hasTicks = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && vibrator.areAllPrimitivesSupported(PRIMITIVE_TICK)

  fun play(kind: String?, strength: String?) {
    val base = when (kind) {
      "key" -> 0.3f
      "grab" -> 0.6f
      else -> 0.4f
    }
    val level = when (strength) {
      "strong" -> 2.2f
      "medium" -> 1.5f
      else -> 1f
    }
    runCatching { vibrator.vibrate(effect((base * level).coerceAtMost(1f))) }
      .onFailure { Log.w("TailRemote", "Haptics", it) }
  }

  private fun effect(scale: Float): VibrationEffect = when {
    hasTicks && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R ->
      VibrationEffect.startComposition().addPrimitive(PRIMITIVE_TICK, scale).compose()
    vibrator.hasAmplitudeControl() -> VibrationEffect.createOneShot(10, (scale * 160).toInt().coerceIn(1, 255))
    else -> VibrationEffect.createPredefined(if (scale > 0.8f) VibrationEffect.EFFECT_CLICK else VibrationEffect.EFFECT_TICK)
  }
}
