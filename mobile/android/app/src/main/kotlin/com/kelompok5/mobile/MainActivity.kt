package com.kelompok5.mobile

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    companion object {
        private const val CHANNEL_NAME = "com.kelompok5.mobile/urgent_notifications"
        private const val URGENT_CHANNEL_ID = "sim_kesiswaan_urgent"
        private const val URGENT_CHANNEL_LABEL = "Notifikasi Penting Kesiswaan"
        private const val EXTRA_NOTIFICATION_ID = "urgent_notification_id"
        private const val REQUEST_POST_NOTIFICATIONS = 1001
    }

    private var methodChannel: MethodChannel? = null
    private var pendingLaunchNotificationId: Int? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        extractNotificationId(intent)?.let { pendingLaunchNotificationId = it }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        extractNotificationId(intent)?.let { notifId ->
            val ch = methodChannel
            if (ch != null) {
                ch.invokeMethod("onNotificationTapped", notifId)
            } else {
                pendingLaunchNotificationId = notifId
            }
        }
    }

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        ensureNotificationChannel()
        val channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, CHANNEL_NAME)
        methodChannel = channel
        channel.setMethodCallHandler { call, result ->
            when (call.method) {
                "requestPermission" -> {
                    ensureNotificationChannel()
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        if (checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQUEST_POST_NOTIFICATIONS)
                        }
                    }
                    result.success(true)
                }
                "showUrgentNotification" -> {
                    val id = call.argument<Int>("id") ?: 0
                    val title = call.argument<String>("title") ?: "Notifikasi Penting"
                    val body = call.argument<String>("body") ?: ""
                    showUrgentOsNotification(id, title, body)
                    result.success(true)
                }
                "consumeLaunchNotificationId" -> {
                    val launchedId = pendingLaunchNotificationId
                    pendingLaunchNotificationId = null
                    result.success(launchedId)
                }
                else -> result.notImplemented()
            }
        }
    }

    private fun extractNotificationId(intent: Intent?): Int? {
        if (intent == null || !intent.hasExtra(EXTRA_NOTIFICATION_ID)) return null
        val id = intent.getIntExtra(EXTRA_NOTIFICATION_ID, -1)
        intent.removeExtra(EXTRA_NOTIFICATION_ID)
        return if (id > 0) id else null
    }

    private fun ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val existing = manager.getNotificationChannel(URGENT_CHANNEL_ID)
            if (existing == null) {
                val channel = NotificationChannel(
                    URGENT_CHANNEL_ID,
                    URGENT_CHANNEL_LABEL,
                    NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = "Pemberitahuan mendesak kesiswaan untuk siswa dan orang tua"
                    enableVibration(true)
                }
                manager.createNotificationChannel(channel)
            }
        }
    }

    @Suppress("DEPRECATION")
    private fun showUrgentOsNotification(id: Int, title: String, body: String) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            return
        }
        ensureNotificationChannel()
        val tapIntent = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
            putExtra(EXTRA_NOTIFICATION_ID, id)
        }
        val pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val pendingIntent = PendingIntent.getActivity(this, id, tapIntent, pendingFlags)

        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, URGENT_CHANNEL_ID)
        } else {
            Notification.Builder(this)
                .setPriority(Notification.PRIORITY_HIGH)
                .setDefaults(Notification.DEFAULT_ALL)
        }

        val notification = builder
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(Notification.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build()

        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(if (id > 0) id else 1000, notification)
    }
}
