package com.shieldai.companion

import android.annotation.SuppressLint
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.PixelFormat
import android.media.AudioAttributes
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.telecom.TelecomManager
import android.util.Log
import android.view.Gravity
import android.view.LayoutInflater
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.TextView
import androidx.core.app.NotificationCompat
import androidx.localbroadcastmanager.content.LocalBroadcastManager
import java.util.concurrent.Executors

class EmergencyOverlayService : Service() {

    private var windowManager: WindowManager? = null
    private var overlayView: View? = null
    private var vibrator: Vibrator? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private val reportExecutor = Executors.newSingleThreadExecutor()

    private val autoDismissRunnable = Runnable { dismissOverlayAndStop() }

    private val callEndedReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == CallRecorderService.ACTION_CALL_ENDED) {
                dismissOverlayAndStop()
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        windowManager = getSystemService(WindowManager::class.java)
        LocalBroadcastManager.getInstance(this).registerReceiver(
            callEndedReceiver,
            IntentFilter(CallRecorderService.ACTION_CALL_ENDED)
        )
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val callerNumber = intent?.getStringExtra(EXTRA_CALLER_NUMBER) ?: "Unknown"
        val riskScore = intent?.getIntExtra(EXTRA_RISK_SCORE, 65) ?: 65
        val categories = intent?.getStringArrayListExtra(EXTRA_CATEGORIES) ?: arrayListOf()
        val incidentId = intent?.getStringExtra(EXTRA_INCIDENT_ID).orEmpty()

        startAlarmVibration()
        postFullScreenEmergencyNotification(callerNumber, riskScore)

        if (!Settings.canDrawOverlays(this)) {
            Log.w(TAG, "SYSTEM_ALERT_WINDOW permission not granted; emergency notification & alarm active.")
            mainHandler.removeCallbacks(autoDismissRunnable)
            mainHandler.postDelayed(autoDismissRunnable, AUTO_DISMISS_MS)
            return START_NOT_STICKY
        }

        showOverlay(callerNumber, riskScore, categories, incidentId)
        mainHandler.removeCallbacks(autoDismissRunnable)
        mainHandler.postDelayed(autoDismissRunnable, AUTO_DISMISS_MS)

        return START_NOT_STICKY
    }

    @SuppressLint("InflateParams")
    private fun showOverlay(
        callerNumber: String,
        riskScore: Int,
        categories: List<String>,
        incidentId: String
    ) {
        if (overlayView != null) {
            removeOverlayView()
        }

        val inflater = LayoutInflater.from(this)
        val view = inflater.inflate(R.layout.emergency_overlay, null)

        val detailsView = view.findViewById<TextView>(R.id.tvRiskDetails)
        val categoryText = if (categories.isNotEmpty()) categories.joinToString(", ") else "Coercion / Impersonation"
        detailsView.text = "Caller: $callerNumber • Risk Score: $riskScore/100\nDetected: $categoryText"

        view.findViewById<Button>(R.id.btnEndCall).setOnClickListener {
            endActiveCall()
            dismissOverlayAndStop()
        }

        view.findViewById<Button>(R.id.btnReportSpam).setOnClickListener {
            reportExecutor.execute {
                SpamReporter(applicationContext).reportSpam(
                    callerNumber = callerNumber,
                    riskScore = riskScore,
                    categories = categories,
                    audioRef = incidentId,
                    incidentId = incidentId
                )
            }
            dismissOverlayAndStop()
        }

        view.findViewById<Button>(R.id.btnDismissOverlay).setOnClickListener {
            dismissOverlayAndStop()
        }

        val layoutParams = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_FULLSCREEN or
                WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.CENTER
        }

        windowManager?.addView(view, layoutParams)
        overlayView = view
    }

    @Suppress("DEPRECATION")
    private fun endActiveCall() {
        try {
            val telecomManager = getSystemService(TelecomManager::class.java) ?: return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                telecomManager.endCall()
            }
        } catch (se: SecurityException) {
            Log.e(TAG, "ANSWER_PHONE_CALLS permission or default dialer role required: ${se.message}")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to end call: ${e.message}")
        }
    }

    private fun startAlarmVibration() {
        try {
            val activeVibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                getSystemService(VibratorManager::class.java)?.defaultVibrator
            } else {
                @Suppress("DEPRECATION")
                getSystemService(Vibrator::class.java)
            } ?: return

            vibrator = activeVibrator
            // Repeating alarm-style pulse pattern: [delay, on, off, on, off, longOn, off]
            val timings = longArrayOf(0, 600, 200, 600, 200, 900, 400)
            val effect = VibrationEffect.createWaveform(timings, 0)

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                val attrs = VibrationAttributes.Builder()
                    .setUsage(VibrationAttributes.USAGE_ALARM)
                    .build()
                activeVibrator.vibrate(effect, attrs)
            } else {
                @Suppress("DEPRECATION")
                val audioAttrs = AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
                @Suppress("DEPRECATION")
                activeVibrator.vibrate(effect, audioAttrs)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Failed to start alarm vibration: ${e.message}")
        }
    }

    private fun stopAlarmVibration() {
        try {
            vibrator?.cancel()
        } catch (e: Exception) {
            Log.w(TAG, "Failed to cancel vibration: ${e.message}")
        }
        vibrator = null
    }

    private fun postFullScreenEmergencyNotification(callerNumber: String, riskScore: Int) {
        val manager = getSystemService(NotificationManager::class.java) ?: return
        val fullScreenIntent = Intent(this, EmergencyOverlayService::class.java).apply {
            putExtra(EXTRA_CALLER_NUMBER, callerNumber)
            putExtra(EXTRA_RISK_SCORE, riskScore)
        }
        val pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        val fullScreenPendingIntent =
            PendingIntent.getService(this, NOTIFICATION_ID_EMERGENCY, fullScreenIntent, pendingFlags)

        val notification = NotificationCompat.Builder(this, CompanionApplication.CHANNEL_EMERGENCY)
            .setSmallIcon(R.drawable.ic_spam_warning)
            .setContentTitle(getString(R.string.overlay_badge))
            .setContentText(getString(R.string.overlay_warning_text))
            .setStyle(
                NotificationCompat.BigTextStyle().bigText(
                    "${getString(R.string.overlay_warning_text)}\nCaller: $callerNumber (Risk: $riskScore/100)"
                )
            )
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setOngoing(true)
            .setFullScreenIntent(fullScreenPendingIntent, true)
            .build()

        manager.notify(NOTIFICATION_ID_EMERGENCY, notification)
    }

    private fun cancelEmergencyNotification() {
        getSystemService(NotificationManager::class.java)?.cancel(NOTIFICATION_ID_EMERGENCY)
    }

    private fun removeOverlayView() {
        overlayView?.let {
            try {
                windowManager?.removeView(it)
            } catch (e: Exception) {
                Log.w(TAG, "Failed to remove overlay view: ${e.message}")
            }
        }
        overlayView = null
    }

    private fun dismissOverlayAndStop() {
        mainHandler.removeCallbacks(autoDismissRunnable)
        stopAlarmVibration()
        cancelEmergencyNotification()
        removeOverlayView()
        stopSelf()
    }

    override fun onDestroy() {
        LocalBroadcastManager.getInstance(this).unregisterReceiver(callEndedReceiver)
        mainHandler.removeCallbacks(autoDismissRunnable)
        stopAlarmVibration()
        cancelEmergencyNotification()
        removeOverlayView()
        reportExecutor.shutdown()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        private const val TAG = "EmergencyOverlayService"
        private const val AUTO_DISMISS_MS = 30_000L
        private const val NOTIFICATION_ID_EMERGENCY = 2003

        const val EXTRA_CALLER_NUMBER = "extra_caller_number"
        const val EXTRA_RISK_SCORE = "extra_risk_score"
        const val EXTRA_CATEGORIES = "extra_categories"
        const val EXTRA_INCIDENT_ID = "extra_incident_id"
    }
}
