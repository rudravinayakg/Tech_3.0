package com.shieldai.companion

import android.content.Context
import android.util.Log
import com.squareup.moshi.JsonClass
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.time.Instant
import java.util.concurrent.TimeUnit

class SpamReporter(private val context: Context) {

    private val prefs = PreferencesManager(context)
    private val client = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .build()

    private val moshi = Moshi.Builder()
        .addLast(KotlinJsonAdapterFactory())
        .build()

    fun reportSpam(
        callerNumber: String,
        riskScore: Int,
        categories: List<String>,
        audioRef: String,
        incidentId: String = ""
    ) {
        val jwt = prefs.getJwtToken()
        val backendUrl = prefs.getBackendUrl()
        if (jwt.isNullOrBlank()) {
            Log.w(TAG, "JWT token missing; cannot submit spam report to /api/reports.")
            return
        }

        val timestamp = Instant.now().toString()
        val payload = ReportRequest(
            incidentId = incidentId.ifBlank { null },
            callerInfo = callerNumber,
            platform = "Android Voice Call",
            notes = "Reported via SHIELD AI Overlay (Cybercrime 1930 format). Categories: ${categories.joinToString(", ")}",
            transcript = "Automated Android Companion report for caller $callerNumber (Risk: $riskScore).",
            callerNumber = callerNumber,
            riskScore = riskScore,
            riskLevel = if (riskScore >= 65) "High" else "Medium",
            categories = categories,
            audioRef = audioRef,
            timestamp = timestamp,
            helpline = "1930"
        )

        val json = moshi.adapter(ReportRequest::class.java).toJson(payload)
        val request = Request.Builder()
            .url("$backendUrl/api/reports")
            .addHeader("Authorization", "Bearer $jwt")
            .post(json.toRequestBody(JSON_MEDIA_TYPE))
            .build()

        try {
            client.newCall(request).execute().use { response ->
                Log.i(TAG, "Spam report submitted to /api/reports status=${response.code}")
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to submit spam report: ${e.message}")
        }
    }

    @JsonClass(generateAdapter = true)
    data class ReportRequest(
        val incidentId: String? = null,
        val callerInfo: String,
        val platform: String,
        val notes: String,
        val transcript: String,
        val callerNumber: String,
        val riskScore: Int,
        val riskLevel: String,
        val categories: List<String>,
        val audioRef: String,
        val timestamp: String,
        val helpline: String
    )

    companion object {
        private const val TAG = "SpamReporter"
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()
    }
}
