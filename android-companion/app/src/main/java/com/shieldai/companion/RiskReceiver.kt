package com.shieldai.companion

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import java.util.concurrent.Executors

class RiskReceiver : BroadcastReceiver() {

    private val sosExecutor = Executors.newSingleThreadExecutor()

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != AudioStreamer.ACTION_RISK_UPDATE) return

        val riskScore = intent.getIntExtra(AudioStreamer.EXTRA_RISK_SCORE, 0)
        val riskLevel = intent.getStringExtra(AudioStreamer.EXTRA_RISK_LEVEL) ?: "Low"
        val categories = intent.getStringArrayListExtra(AudioStreamer.EXTRA_CATEGORIES) ?: arrayListOf()
        val incidentId = intent.getStringExtra(AudioStreamer.EXTRA_INCIDENT_ID).orEmpty()
        val callerNumber = intent.getStringExtra(AudioStreamer.EXTRA_CALLER_NUMBER) ?: "Unknown"
        val transcript = intent.getStringExtra(AudioStreamer.EXTRA_TRANSCRIPT).orEmpty()

        Log.d(TAG, "Risk update received: score=$riskScore level=$riskLevel caller=$callerNumber")

        if (riskScore >= HIGH_RISK_THRESHOLD) {
            val overlayIntent = Intent(context, EmergencyOverlayService::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                putExtra(EmergencyOverlayService.EXTRA_CALLER_NUMBER, callerNumber)
                putExtra(EmergencyOverlayService.EXTRA_RISK_SCORE, riskScore)
                putStringArrayListExtra(EmergencyOverlayService.EXTRA_CATEGORIES, categories)
                putExtra(EmergencyOverlayService.EXTRA_INCIDENT_ID, incidentId)
            }
            context.startService(overlayIntent)

            sosExecutor.execute {
                FamilyNotifier(context.applicationContext).sendSOS(
                    incidentId = incidentId,
                    callerNumber = callerNumber,
                    riskScore = riskScore,
                    summary = transcript
                )
            }
        }
    }

    companion object {
        private const val TAG = "RiskReceiver"
        const val HIGH_RISK_THRESHOLD = 65
    }
}
