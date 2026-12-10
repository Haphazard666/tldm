package one.haphazard.tldm.background

import android.content.Intent
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class TldmBackgroundModule : Module() {
  // React Native pauses JS timers once the app is in the background, unless a headless JS task
  // is running. While sending, we run one (the JS side ends it in stopSending), so timeouts and
  // retries keep working after the share sheet closes.
  private fun keepJsAwake(ctx: android.content.Context) {
    val rc = ctx as? ReactContext ?: return
    UiThreadUtil.runOnUiThread {
      try {
        val tasks = HeadlessJsTaskContext.getInstance(rc)
        if (keepAliveTask != null && tasks.isTaskRunning(keepAliveTask!!)) return@runOnUiThread
        keepAliveTask = tasks.startTask(HeadlessJsTaskConfig(KEEP_ALIVE_TASK, Arguments.createMap(), 0L, true))
      } catch (e: Exception) {
        keepAliveTask = null // not fatal: sends still work while the app is open
      }
    }
  }

  companion object {
    const val KEEP_ALIVE_TASK = "TldmKeepAlive"
    @Volatile private var keepAliveTask: Int? = null
  }

  override fun definition() = ModuleDefinition {
    Name("TldmBackground")

    // Hides TL;DM and returns to the app the user shared from; the JS keeps running.
    Function("moveToBack") {
      appContext.currentActivity?.moveTaskToBack(true) ?: false
    }

    Function("startSending") { text: String ->
      val ctx = appContext.reactContext ?: return@Function false
      keepJsAwake(ctx)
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
