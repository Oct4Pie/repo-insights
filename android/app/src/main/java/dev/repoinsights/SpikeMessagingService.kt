package dev.repoinsights

import android.Manifest
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

class SpikeMessagingService : FirebaseMessagingService() {
  override fun onNewToken(token: String) {
    val app = application as InsightsApplication
    app.cache.read()?.credentials?.let { credentials ->
      runCatching { app.repository.registerDevice(credentials, token) }
    }
  }

  override fun onMessageReceived(message: RemoteMessage) {
    if (Build.VERSION.SDK_INT >= 33 &&
        checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) !=
            PackageManager.PERMISSION_GRANTED) {
      return
    }
    val body = message.notification?.body ?: return
    val open =
        PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
    val notice =
        Notification.Builder(this, "traffic_spikes")
            .setSmallIcon(android.R.drawable.stat_notify_more)
            .setContentTitle("Traffic spike")
            .setContentText(body)
            .setContentIntent(open)
            .setAutoCancel(true)
            .build()
    getSystemService(NotificationManager::class.java).notify(body.hashCode(), notice)
  }
}
