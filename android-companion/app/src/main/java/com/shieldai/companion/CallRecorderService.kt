package com.shieldai.companion

import android.app.Notification
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.MediaRecorder
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.telephony.PhoneStateListener
import android.telephony.TelephonyCallback
import android.telephony.TelephonyManager
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.localbroadcastmanager.content.LocalBroadcastManager
import java.io.File
import java.util.concurrent.Executors

class CallRecorderService : Service() {

    private var mediaRecorder: MediaRecorder? = null
    private var currentChunkFile: File? = null
    private var callerNumber: String = "Unknown"
    private var isRecording = false

    private val mainHandler = Handler(Looper.getMainLooper())
    private val streamExecutor = Executors.newSingleThreadExecutor()
    private lateinit var audioStreamer: AudioStreamer
    private var telephonyManager: TelephonyManager? = null
    private var telephonyCallback: TelephonyCallback? = null
    @Suppress("DEPRECATION")
    private var phoneStateListener: PhoneStateListener? = null

    private val chunkRotationRunnable = object : Runnable {
        override fun run() {
            if (!isRecording) return
            rotateChunkAndStream()
            mainHandler.postDelayed(this, CHUNK_DURATION_MS)
        }
    }

    override fun onCreate() {
        super.onCreate()
        audioStreamer = AudioStreamer(applicationContext)
        telephonyManager = getSystemService(TelephonyManager::class.java)
        registerCallStateListener()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP_RECORDING -> {
                stopRecordingAndSelf()
                return START_NOT_STICKY
            }
            else -> {
                callerNumber = intent?.getStringExtra(EXTRA_CALLER_NUMBER) ?: "Unknown"
                startForegroundWithTypes(buildNotification())
                if (!isRecording) {
                    isRecording = true
                    startNewChunkRecording()
                    mainHandler.postDelayed(chunkRotationRunnable, CHUNK_DURATION_MS)
                }
            }
        }
        return START_STICKY
    }

    private fun startForegroundWithTypes(notification: Notification) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE or
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_PHONE_CALL
            )
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun buildNotification(): Notification {
        return NotificationCompat.Builder(this, CompanionApplication.CHANNEL_ANALYSIS)
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentTitle(getString(R.string.app_name))
            .setContentText("${getString(R.string.analyzing_call_notification)} ($callerNumber)")
            .setOngoing(true)
            .build()
    }

    private fun startNewChunkRecording() {
        try {
            val file = File(cacheDir, "shield_chunk_${System.currentTimeMillis()}.m4a")
            currentChunkFile = file

            val recorder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(this)
            } else {
                @Suppress("DEPRECATION")
                MediaRecorder()
            }

            recorder.apply {
                setAudioSource(MediaRecorder.AudioSource.VOICE_COMMUNICATION)
                setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                setAudioSamplingRate(16000)
                setAudioEncodingBitRate(64000)
                setOutputFile(file.absolutePath)
                prepare()
                start()
            }
            mediaRecorder = recorder
        } catch (e: Exception) {
            Log.e(TAG, "Failed to start MediaRecorder chunk: ${e.message}")
        }
    }

    private fun rotateChunkAndStream() {
        val finishedFile = stopCurrentRecorder()
        startNewChunkRecording()

        if (finishedFile != null && finishedFile.exists() && finishedFile.length() > 0) {
            streamExecutor.execute {
                audioStreamer.streamAudioChunk(finishedFile, callerNumber)
                finishedFile.delete()
            }
        }
    }

    private fun stopCurrentRecorder(): File? {
        val file = currentChunkFile
        currentChunkFile = null
        try {
            mediaRecorder?.apply {
                stop()
                reset()
                release()
            }
        } catch (e: Exception) {
            Log.w(TAG, "Recorder stop warning: ${e.message}")
        } finally {
            mediaRecorder = null
        }
        return file
    }

    private fun registerCallStateListener() {
        val tm = telephonyManager ?: return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val callback = object : TelephonyCallback(), TelephonyCallback.CallStateListener {
                override fun onCallStateChanged(state: Int) {
                    if (state == TelephonyManager.CALL_STATE_IDLE && isRecording) {
                        onCallEnded()
                    }
                }
            }
            telephonyCallback = callback
            try {
                tm.registerTelephonyCallback(mainExecutor, callback)
            } catch (se: SecurityException) {
                Log.w(TAG, "READ_PHONE_STATE not granted: ${se.message}")
            }
        } else {
            @Suppress("DEPRECATION")
            val listener = object : PhoneStateListener() {
                @Deprecated("Deprecated in Java")
                override fun onCallStateChanged(state: Int, phoneNumber: String?) {
                    if (state == TelephonyManager.CALL_STATE_IDLE && isRecording) {
                        onCallEnded()
                    }
                }
            }
            phoneStateListener = listener
            try {
                @Suppress("DEPRECATION")
                tm.listen(listener, PhoneStateListener.LISTEN_CALL_STATE)
            } catch (se: SecurityException) {
                Log.w(TAG, "READ_PHONE_STATE not granted: ${se.message}")
            }
        }
    }

    private fun onCallEnded() {
        LocalBroadcastManager.getInstance(this).sendBroadcast(Intent(ACTION_CALL_ENDED))
        stopRecordingAndSelf()
    }

    private fun stopRecordingAndSelf() {
        isRecording = false
        mainHandler.removeCallbacks(chunkRotationRunnable)
        val lastFile = stopCurrentRecorder()
        if (lastFile != null && lastFile.exists() && lastFile.length() > 0) {
            streamExecutor.execute {
                audioStreamer.streamAudioChunk(lastFile, callerNumber)
                lastFile.delete()
            }
        }
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        val tm = telephonyManager
        if (tm != null) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                telephonyCallback?.let { tm.unregisterTelephonyCallback(it) }
            } else {
                @Suppress("DEPRECATION")
                phoneStateListener?.let { tm.listen(it, PhoneStateListener.LISTEN_NONE) }
            }
        }
        mainHandler.removeCallbacks(chunkRotationRunnable)
        stopCurrentRecorder()
        streamExecutor.shutdown()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    companion object {
        private const val TAG = "CallRecorderService"
        private const val NOTIFICATION_ID = 2002
        private const val CHUNK_DURATION_MS = 5_000L

        const val ACTION_START_RECORDING = "com.shieldai.companion.START_RECORDING"
        const val ACTION_STOP_RECORDING = "com.shieldai.companion.STOP_RECORDING"
        const val ACTION_CALL_ENDED = "com.shieldai.companion.CALL_ENDED"
        const val EXTRA_CALLER_NUMBER = "extra_caller_number"
    }
}
