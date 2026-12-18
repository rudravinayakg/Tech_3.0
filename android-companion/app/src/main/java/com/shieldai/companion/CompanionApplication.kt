package com.shieldai.companion

import android.app.Application
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.IntentFilter
import android.os.Build
import androidx.localbroadcastmanager.content.LocalBroadcastManager

class CompanionApplication : Application() {

    private lateinit var riskReceiver: RiskReceiver

    override fun onCreate() {
        super.onCreate()
        createNotificationChannels()

        riskReceiver = RiskReceiver()
        val filter = IntentFilter(AudioStreamer.ACTION_RISK_UPDATE)
        LocalBroadcastManager.getInstance(this).registerReceiver(riskReceiver, filter)
    }

    private fun createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(NotificationManager::class.java) ?: return

            val analysisChannel = NotificationChannel(
                CHANNEL_ANALYSIS,
                getString(R.string.channel_analysis_name),
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Background call and message screening status"
            }

            val emergencyChannel = NotificationChannel(
                CHANNEL_EMERGENCY,
                getString(R.string.channel_emergency_name),
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "High-risk digital arrest and coercion alerts"
            }

            manager.createNotificationChannel(analysisChannel)
            manager.createNotificationChannel(emergencyChannel)
        }
    }

    companion object {
        const val CHANNEL_ANALYSIS = "shield_call_analysis"
        const val CHANNEL_EMERGENCY = "shield_emergency_alerts"
    }
}
