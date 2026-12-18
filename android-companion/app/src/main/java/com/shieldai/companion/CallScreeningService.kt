package com.shieldai.companion

import android.app.NotificationManager
import android.content.Intent
import android.os.Build
import android.telecom.Call
import android.telecom.CallScreeningService as AndroidCallScreeningService
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

class CallScreeningService : AndroidCallScreeningService() {

    override fun onScreenCall(callDetails: Call.Details) {
        val callerNumber = callDetails.handle?.schemeSpecificPart ?: "Unknown"
        val isIncoming = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            callDetails.callDirection == Call.Details.DIRECTION_INCOMING
        } else {
            true
        }

        if (isIncoming && isSuspiciousOrUnknown(callDetails, callerNumber)) {
            postAnalyzingNotification(callerNumber)
            startCallRecorder(callerNumber)
        }

        // Do not auto-reject; allow user to answer while SHIELD AI monitors in real time.
        val response = CallResponse.Builder()
            .setDisallowCall(false)
            .setRejectCall(false)
            .setSkipCallLog(false)
            .setSkipNotification(false)
            .build()

        respondToCall(callDetails, response)
    }

    private fun isSuspiciousOrUnknown(callDetails: Call.Details, callerNumber: String): Boolean {
        if (callerNumber == "Unknown" || callerNumber.isBlank()) return true
        // Treat callers without verified STIR/SHAKEN pass or unknown caller display as candidates for screening.
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            callDetails.callerNumberVerificationStatus != android.telecom.Connection.VERIFICATION_STATUS_PASSED
        } else {
            true
        }
    }

    private fun startCallRecorder(callerNumber: String) {
        val recorderIntent = Intent(this, CallRecorderService::class.java).apply {
            action = CallRecorderService.ACTION_START_RECORDING
            putExtra(CallRecorderService.EXTRA_CALLER_NUMBER, callerNumber)
        }
        ContextCompat.startForegroundService(this, recorderIntent)
    }

    private fun postAnalyzingNotification(callerNumber: String) {
        val manager = getSystemService(NotificationManager::class.java) ?: return
        val notification = NotificationCompat.Builder(this, CompanionApplication.CHANNEL_ANALYSIS)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle(getString(R.string.app_name))
            .setContentText("${getString(R.string.analyzing_call_notification)} ($callerNumber)")
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOngoing(true)
            .build()
        manager.notify(NOTIFICATION_ID_SCREENING, notification)
    }

    companion object {
        private const val NOTIFICATION_ID_SCREENING = 2001
    }
}
