package one.haphazard.tldm.background

import android.content.Intent
import androidx.core.content.ContextCompat
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class TldmBackgroundModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("TldmBackground")

    // Hides TL;DM and returns to the app the user shared from; the JS keeps running.
    Function("moveToBack") {
      appContext.currentActivity?.moveTaskToBack(true) ?: false
    }

    Function("startSending") { text: String ->
      val ctx = appContext.reactContext ?: return@Function false
      try {
        ContextCompat.startForegroundService(ctx, Intent(ctx, SendService::class.java).putExtra(SendService.EXTRA_TEXT, text))
        true
      } catch (e: Exception) {
        false // e.g. background-start restrictions; the send still runs, just unprotected
      }
    }

    Function("stopSending") {
      val ctx = appContext.reactContext ?: return@Function false
      ctx.stopService(Intent(ctx, SendService::class.java))
    }

    Function("notify") { title: String, text: String, kind: String ->
      val ctx = appContext.reactContext ?: return@Function false
      SendService.notifyResult(ctx, title, text, kind == "sent")
    }
  }
}
