package com.shieldai.companion

import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.localbroadcastmanager.content.LocalBroadcastManager
import com.squareup.moshi.JsonClass
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.File
import java.util.concurrent.TimeUnit

class AudioStreamer(private val context: Context) {

    private val prefs = PreferencesManager(context)
    private val client = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .writeTimeout(25, TimeUnit.SECONDS)
        .build()

    private val moshi = Moshi.Builder()
        .addLast(KotlinJsonAdapterFactory())
        .build()

    fun streamAudioChunk(audioFile: File, callerNumber: String) {
        val jwt = prefs.getJwtToken()
        val backendUrl = prefs.getBackendUrl()

        // Prefer authenticated backend /api/analysis/voice; fall back to AI engine /ai/transcribe -> /ai/analyze
        if (!jwt.isNullOrBlank()) {
            val voiceSuccess = postToBackendVoice(backendUrl, jwt, audioFile, callerNumber)
            if (voiceSuccess) return
        }

        val transcript = postToAiTranscribe(prefs.getAiUrl(), audioFile) ?: return
        analyzeWithAiEngine(prefs.getAiUrl(), transcript, "voice_chunk", callerNumber)
    }

    fun analyzeText(text: String, source: String, callerNumber: String) {
        val jwt = prefs.getJwtToken()
        val backendUrl = prefs.getBackendUrl()

        if (!jwt.isNullOrBlank()) {
            val faceScore = if (FaceAuthenticityBridge.enabled) FaceAuthenticityBridge.lastFaceRiskScore else null
            val emblemScore = if (FaceAuthenticityBridge.enabled) FaceAuthenticityBridge.lastEmblemRiskScore else null
            val faceReasons = if (FaceAuthenticityBridge.enabled) FaceAuthenticityBridge.lastReasonTags else emptyList()
            val reqJson = moshi.adapter(TextAnalyzeRequest::class.java)
                .toJson(
                    TextAnalyzeRequest(
                        text = text,
                        source = source,
                        faceRiskScore = faceScore,
                        emblemRiskScore = emblemScore,
                        faceReasons = faceReasons
                    )
                )
            val request = Request.Builder()
                .url("$backendUrl/api/analysis/text")
                .addHeader("Authorization", "Bearer $jwt")
                .post(reqJson.toRequestBody(JSON_MEDIA_TYPE))
                .build()

            try {
                client.newCall(request).execute().use { response ->
                    if (response.isSuccessful) {
                        val body = response.body?.string().orEmpty()
                        val parsed = moshi.adapter(BackendAnalysisResponse::class.java).fromJson(body)
                        val score = parsed?.analysis?.riskScore ?: parsed?.riskScore ?: 0
                        val labels = parsed?.threatLabels
                            ?: parsed?.analysis?.detectedCategories?.mapNotNull { it.label }
                            ?: emptyList()
                        broadcastRisk(
                            riskScore = score,
                            riskLevel = parsed?.analysis?.riskLevel ?: parsed?.riskLevel ?: "Low",
                            categories = labels,
                            incidentId = parsed?.incidentId.orEmpty(),
                            callerNumber = callerNumber,
                            transcript = parsed?.analysis?.transcript ?: text
                        )
                        return
                    }
                }
            } catch (e: Exception) {
                Log.w(TAG, "Backend /api/analysis/text failed, trying AI engine: ${e.message}")
            }
        }

        analyzeWithAiEngine(prefs.getAiUrl(), text, source, callerNumber)
    }

    private fun postToBackendVoice(
        backendUrl: String,
        jwt: String,
        audioFile: File,
        callerNumber: String
    ): Boolean {
        return try {
            val body = MultipartBody.Builder()
                .setType(MultipartBody.FORM)
                .addFormDataPart(
                    "audio",
                    audioFile.name,
                    audioFile.asRequestBody("audio/mp4".toMediaType())
                )
                .addFormDataPart("source", "voice_chunk")
                .build()

            val request = Request.Builder()
                .url("$backendUrl/api/analysis/voice")
                .addHeader("Authorization", "Bearer $jwt")
                .post(body)
                .build()

            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) return false
                val json = response.body?.string().orEmpty()
                val parsed = moshi.adapter(BackendAnalysisResponse::class.java).fromJson(json)
                val score = parsed?.analysis?.riskScore ?: parsed?.riskScore ?: 0
                val labels = parsed?.threatLabels
                    ?: parsed?.analysis?.detectedCategories?.mapNotNull { it.label }
                    ?: emptyList()
                broadcastRisk(
                    riskScore = score,
                    riskLevel = parsed?.analysis?.riskLevel ?: parsed?.riskLevel ?: "Low",
                    categories = labels,
                    incidentId = parsed?.incidentId.orEmpty(),
                    callerNumber = callerNumber,
                    transcript = parsed?.analysis?.transcript.orEmpty()
                )
                true
            }
        } catch (e: Exception) {
            Log.w(TAG, "Backend /api/analysis/voice failed: ${e.message}")
            false
        }
    }

    private fun postToAiTranscribe(aiUrl: String, audioFile: File): String? {
        return try {
            val body = MultipartBody.Builder()
                .setType(MultipartBody.FORM)
                .addFormDataPart(
                    "audio",
                    audioFile.name,
                    audioFile.asRequestBody("audio/mp4".toMediaType())
                )
                .build()

            val request = Request.Builder()
                .url("$aiUrl/ai/transcribe")
                .post(body)
                .build()

            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) return null
                val json = response.body?.string().orEmpty()
                val parsed = moshi.adapter(TranscribeResponse::class.java).fromJson(json)
                parsed?.transcript?.takeIf { it.isNotBlank() }
            }
        } catch (e: Exception) {
            Log.e(TAG, "AI /ai/transcribe error: ${e.message}")
            null
        }
    }

    private fun analyzeWithAiEngine(
        aiUrl: String,
        text: String,
        source: String,
        callerNumber: String
    ) {
        try {
            val reqJson = moshi.adapter(TextAnalyzeRequest::class.java)
                .toJson(TextAnalyzeRequest(text = text, source = source))
            val request = Request.Builder()
                .url("$aiUrl/ai/analyze")
                .post(reqJson.toRequestBody(JSON_MEDIA_TYPE))
                .build()

            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) return
                val json = response.body?.string().orEmpty()
                val parsed = moshi.adapter(AnalysisPayload::class.java).fromJson(json) ?: return
                val labels = parsed.detectedCategories?.mapNotNull { it.label } ?: emptyList()
                broadcastRisk(
                    riskScore = parsed.riskScore ?: 0,
                    riskLevel = parsed.riskLevel ?: "Low",
                    categories = labels,
                    incidentId = "",
                    callerNumber = callerNumber,
                    transcript = parsed.transcript ?: text
                )
            }
        } catch (e: Exception) {
            Log.e(TAG, "AI /ai/analyze error: ${e.message}")
        }
    }

    private fun broadcastRisk(
        riskScore: Int,
        riskLevel: String,
        categories: List<String>,
        incidentId: String,
        callerNumber: String,
        transcript: String
    ) {
        val intent = Intent(ACTION_RISK_UPDATE).apply {
            putExtra(EXTRA_RISK_SCORE, riskScore)
            putExtra(EXTRA_RISK_LEVEL, riskLevel)
            putStringArrayListExtra(EXTRA_CATEGORIES, ArrayList(categories))
            putExtra(EXTRA_INCIDENT_ID, incidentId)
            putExtra(EXTRA_CALLER_NUMBER, callerNumber)
            putExtra(EXTRA_TRANSCRIPT, transcript)
        }
        LocalBroadcastManager.getInstance(context).sendBroadcast(intent)
    }

    @JsonClass(generateAdapter = true)
    data class TextAnalyzeRequest(
        val text: String,
        val source: String,
        val faceRiskScore: Int? = null,
        val emblemRiskScore: Int? = null,
        val faceReasons: List<String> = emptyList()
    )

    @JsonClass(generateAdapter = true)
    data class TranscribeResponse(val transcript: String? = null)

    @JsonClass(generateAdapter = true)
    data class DetectedCategory(val category: String? = null, val label: String? = null)

    @JsonClass(generateAdapter = true)
    data class AnalysisPayload(
        val transcript: String? = null,
        val riskScore: Int? = null,
        val riskLevel: String? = null,
        val detectedCategories: List<DetectedCategory>? = null
    )

    @JsonClass(generateAdapter = true)
    data class BackendAnalysisResponse(
        val incidentId: String? = null,
        val riskScore: Int? = null,
        val riskLevel: String? = null,
        val threatLabels: List<String>? = null,
        val analysis: AnalysisPayload? = null
    )

    companion object {
        private const val TAG = "AudioStreamer"
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()

        const val ACTION_RISK_UPDATE = "com.shieldai.companion.RISK_UPDATE"
        const val EXTRA_RISK_SCORE = "extra_risk_score"
        const val EXTRA_RISK_LEVEL = "extra_risk_level"
        const val EXTRA_CATEGORIES = "extra_categories"
        const val EXTRA_INCIDENT_ID = "extra_incident_id"
        const val EXTRA_CALLER_NUMBER = "extra_caller_number"
        const val EXTRA_TRANSCRIPT = "extra_transcript"
    }
}
