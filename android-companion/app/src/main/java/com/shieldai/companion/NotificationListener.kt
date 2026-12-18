package com.shieldai.companion

import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import java.util.concurrent.Executors

class NotificationListener : NotificationListenerService() {

    private val executor = Executors.newSingleThreadExecutor()

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val notification = sbn?.notification ?: return
        val pkg = sbn.packageName ?: return
        if (!MONITORED_PACKAGES.contains(pkg)) return

        val extras = notification.extras ?: return
        val title = extras.getCharSequence("android.title")?.toString().orEmpty()
        val text = extras.getCharSequence("android.bigText")?.toString()
            ?: extras.getCharSequence("android.text")?.toString().orEmpty()

        val combined = "$title $text".trim()
        if (combined.isBlank() || !containsScamKeywords(combined)) return

        val source = when (pkg) {
            "com.whatsapp", "com.whatsapp.w4b" -> "whatsapp_notification"
            "org.telegram.messenger" -> "telegram_notification"
            else -> "sms_notification"
        }

        executor.execute {
            AudioStreamer(applicationContext).analyzeText(
                text = combined,
                source = source,
                callerNumber = title.ifBlank { pkg }
            )
        }
    }

    private fun containsScamKeywords(content: String): Boolean {
        val lower = content.lowercase()
        return SCAM_KEYWORDS.any { lower.contains(it) }
    }

    override fun onDestroy() {
        executor.shutdownNow()
        super.onDestroy()
    }

    companion object {
        private val MONITORED_PACKAGES = setOf(
            "com.whatsapp",
            "com.whatsapp.w4b",
            "org.telegram.messenger",
            "com.google.android.apps.messaging",
            "com.android.mms"
        )

        private val SCAM_KEYWORDS = listOf(
            "cbi",
            "enforcement directorate",
            "ed officer",
            "digital arrest",
            "arrest warrant",
            "money laundering",
            "cyber crime",
            "police",
            "aadhaar",
            "do not disconnect",
            "transfer",
            "escrow",
            "otp"
        )
    }
}
