package com.shieldai.companion

import android.content.Context
import android.os.Build
import android.telephony.SmsManager
import android.util.Log
import com.squareup.moshi.JsonClass
import com.squareup.moshi.Moshi
import com.squareup.moshi.kotlin.reflect.KotlinJsonAdapterFactory
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.util.concurrent.TimeUnit

class FamilyNotifier(private val context: Context) {

    private val prefs = PreferencesManager(context)
    private val client = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .build()

    private val moshi = Moshi.Builder()
        .addLast(KotlinJsonAdapterFactory())
        .build()

    fun sendSOS(
        incidentId: String,
        callerNumber: String,
        riskScore: Int,
        summary: String
    ) {
        val jwt = prefs.getJwtToken()
        val backendUrl = prefs.getBackendUrl()
        val userName = prefs.getUserName()

        if (jwt.isNullOrBlank()) {
            Log.w(TAG, "JWT token missing; cannot fetch trusted contacts or trigger backend SOS.")
            return
        }

        // 1. Trigger backend /api/emergency/sos (logs incident + 1930 reference + push dispatch)
        triggerBackendSos(backendUrl, jwt, incidentId, callerNumber, riskScore, summary)

        // 2. Fetch trusted contacts from /api/contacts and send direct SMS alerts
        val contacts = fetchContacts(backendUrl, jwt)
        val detailsLink = if (incidentId.isNotBlank()) {
            "$backendUrl/emergency/$incidentId"
        } else {
            "$backendUrl/emergency"
        }
        val smsText =
            "🚨 SHIELD AI ALERT: $userName may be in a digital arrest scam. Call them now. Details: $detailsLink"

        for (contact in contacts) {
            val phone = contact.phone?.trim().orEmpty()
            if (phone.isNotBlank()) {
                sendSms(phone, smsText)
            }
        }
    }

    private fun fetchContacts(backendUrl: String, jwt: String): List<TrustedContact> {
        return try {
            val request = Request.Builder()
                .url("$backendUrl/api/contacts")
                .addHeader("Authorization", "Bearer $jwt")
                .get()
                .build()

            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) return emptyList()
                val json = response.body?.string().orEmpty()
                val parsed = moshi.adapter(ContactsResponse::class.java).fromJson(json)
                parsed?.contacts ?: emptyList()
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to fetch /api/contacts: ${e.message}")
            emptyList()
        }
    }

    private fun triggerBackendSos(
        backendUrl: String,
        jwt: String,
        incidentId: String,
        callerNumber: String,
        riskScore: Int,
        summary: String
    ) {
        try {
            val payload = SosRequest(
                incidentId = incidentId.ifBlank { null },
                riskContext = RiskContext(
                    riskScore = riskScore,
                    riskLevel = if (riskScore >= 65) "High" else "Medium",
                    summary = summary.ifBlank { "High-risk call from $callerNumber detected by Android Companion." }
                )
            )
            val json = moshi.adapter(SosRequest::class.java).toJson(payload)
            val request = Request.Builder()
                .url("$backendUrl/api/emergency/sos")
                .addHeader("Authorization", "Bearer $jwt")
                .post(json.toRequestBody(JSON_MEDIA_TYPE))
                .build()

            client.newCall(request).execute().use { response ->
                Log.i(TAG, "Backend /api/emergency/sos status=${response.code}")
            }
        } catch (e: Exception) {
            Log.e(TAG, "Failed to trigger /api/emergency/sos: ${e.message}")
        }
    }

    @Suppress("DEPRECATION")
    private fun sendSms(phone: String, message: String) {
        try {
            val smsManager = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                context.getSystemService(SmsManager::class.java)
            } else {
                SmsManager.getDefault()
            }
            val parts = smsManager?.divideMessage(message) ?: return
            smsManager.sendMultipartTextMessage(phone, null, parts, null, null)
            Log.i(TAG, "SOS SMS sent to $phone")
        } catch (se: SecurityException) {
            Log.e(TAG, "SEND_SMS permission not granted: ${se.message}")
        } catch (e: Exception) {
            Log.e(TAG, "Failed to send SMS to $phone: ${e.message}")
        }
    }

    @JsonClass(generateAdapter = true)
    data class TrustedContact(
        val id: String? = null,
        val name: String? = null,
        val relation: String? = null,
        val phone: String? = null
    )

    @JsonClass(generateAdapter = true)
    data class ContactsResponse(val contacts: List<TrustedContact> = emptyList())

    @JsonClass(generateAdapter = true)
    data class RiskContext(
        val riskScore: Int,
        val riskLevel: String,
        val summary: String
    )

    @JsonClass(generateAdapter = true)
    data class SosRequest(
        val incidentId: String? = null,
        val riskContext: RiskContext
    )

    companion object {
        private const val TAG = "FamilyNotifier"
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()
    }
}
