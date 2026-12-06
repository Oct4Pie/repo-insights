package dev.repoinsights

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions

class InsightsApplication : Application() {
    lateinit var cache: DashboardCache
        private set
    lateinit var repository: DashboardRepository
        private set

    override fun onCreate() {
        super.onCreate()
        cache = EncryptedCache(this)
        repository = DashboardRepository(cache, allowLocalHttp = BuildConfig.DEBUG)
        val channel = NotificationChannel("traffic_spikes", "Traffic spikes", NotificationManager.IMPORTANCE_DEFAULT)
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        if (BuildConfig.FCM_APP_ID.isNotEmpty()) {
            FirebaseApp.initializeApp(this, FirebaseOptions.Builder()
                .setApplicationId(BuildConfig.FCM_APP_ID)
                .setProjectId(BuildConfig.FCM_PROJECT_ID)
                .setGcmSenderId(BuildConfig.FCM_SENDER_ID)
                .setApiKey(BuildConfig.FCM_API_KEY)
                .build())
        }
    }
}
