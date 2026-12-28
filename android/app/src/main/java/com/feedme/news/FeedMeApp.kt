package com.feedme.news

import android.app.Application
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit

class FeedMeApp : Application() {
    override fun onCreate() {
        super.onCreate()
        scheduleBackgroundAutoUpdate()
    }

    private fun scheduleBackgroundAutoUpdate() {
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

        // Cek & unduh update APK otomatis di background setiap 6 jam tanpa membuka browser
        val periodicWork = PeriodicWorkRequestBuilder<AutoUpdateWorker>(6, TimeUnit.HOURS)
            .setConstraints(constraints)
            .build()

        WorkManager.getInstance(this).enqueueUniquePeriodicWork(
            "feedme_periodic_auto_update",
            ExistingPeriodicWorkPolicy.KEEP,
            periodicWork
        )

        // Jalankan satu kali pemeriksaan cepat di background saat aplikasi dibuka
        val immediateWork = OneTimeWorkRequestBuilder<AutoUpdateWorker>()
            .setConstraints(constraints)
            .build()

        WorkManager.getInstance(this).enqueueUniqueWork(
            "feedme_startup_auto_update",
            ExistingWorkPolicy.REPLACE,
            immediateWork
        )
    }
}
