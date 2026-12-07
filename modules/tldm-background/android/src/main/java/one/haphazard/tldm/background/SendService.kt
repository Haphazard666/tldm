package one.haphazard.tldm.background

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/** Keeps TL;DM alive while a share is read, summarized and emailed. Stops itself after 3 minutes. */
class SendService : Service() {
  private val handler = Handler(Looper.getMainLooper())
  private val watchdog = Runnable { stopSelf() }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    ensureChannels(this)
    val text = intent?.getStringExtra(EXTRA_TEXT) ?: "Sending to your inbox…"
    val n = NotificationCompat.Builder(this, CHANNEL_WORK)
      .setSmallIcon(android.R.drawable.stat_sys_upload)
      .setContentTitle("TL;DM")
      .setContentText(text)
      .setOngoing(true)
      .setSilent(true)
      .setProgress(0, 0, true)
      .build()
    val type = if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC else 0
    ServiceCompat.startForeground(this, ID_WORK, n, type)
    handler.removeCallbacks(watchdog)
    handler.postDelayed(watchdog, 3 * 60 * 1000L)
    return START_NOT_STICKY
  }

  override fun onTimeout(startId: Int, fgsType: Int) {
    stopSelf()
  }

  override fun onDestroy() {
    handler.removeCallbacks(watchdog)
    super.onDestroy()
  }

  companion object {
    const val EXTRA_TEXT = "text"
    private const val CHANNEL_WORK = "sending"
    private const val CHANNEL_RESULT = "results"
    // Channel importance is fixed once created, so the popup version needs a new id.
    private const val CHANNEL_SENT = "sent_popup"
    private const val ID_WORK = 1001

    fun ensureChannels(ctx: Context) {
      if (Build.VERSION.SDK_INT < 26) return
      val nm = ctx.getSystemService(NotificationManager::class.java)
      nm.createNotificationChannel(NotificationChannel(CHANNEL_WORK, "Sending", NotificationManager.IMPORTANCE_LOW))
      nm.createNotificationChannel(NotificationChannel(CHANNEL_RESULT, "Problems sending", NotificationManager.IMPORTANCE_DEFAULT))
      nm.deleteNotificationChannel("sent")
      nm.createNotificationChannel(NotificationChannel(CHANNEL_SENT, "Sent", NotificationManager.IMPORTANCE_HIGH))
    }

    /** sent = quiet "Sent" channel with a check icon; otherwise the "Problems sending" channel. */
    fun notifyResult(ctx: Context, title: String, text: String, sent: Boolean = false): Boolean {
      if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return false
      ensureChannels(ctx)
      val open = ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)
      val pi = open?.let { android.app.PendingIntent.getActivity(ctx, 0, it, android.app.PendingIntent.FLAG_IMMUTABLE) }
      val n = NotificationCompat.Builder(ctx, if (sent) CHANNEL_SENT else CHANNEL_RESULT)
        .setSmallIcon(if (sent) android.R.drawable.stat_sys_upload_done else android.R.drawable.stat_notify_error)
        .setContentTitle(title)
        .setContentText(text)
        .setStyle(NotificationCompat.BigTextStyle().bigText(text))
        .setAutoCancel(true)
        .setPriority(if (sent) NotificationCompat.PRIORITY_HIGH else NotificationCompat.PRIORITY_DEFAULT)
        .apply { if (pi != null) setContentIntent(pi) }
        .build()
      NotificationManagerCompat.from(ctx).notify((System.currentTimeMillis() % 100000).toInt(), n)
      return true
    }
  }
}
