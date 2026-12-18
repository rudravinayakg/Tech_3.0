package com.shieldai.companion

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

class PreferencesManager(context: Context) {

    private val prefs: SharedPreferences

    init {
        val masterKey = MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build()

        prefs = EncryptedSharedPreferences.create(
            context,
            PREFS_NAME,
            masterKey,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
        )
    }

    fun saveJwtToken(token: String) {
        prefs.edit().putString(KEY_JWT_TOKEN, token).apply()
    }

    fun getJwtToken(): String? = prefs.getString(KEY_JWT_TOKEN, null)

    fun saveUserName(name: String) {
        prefs.edit().putString(KEY_USER_NAME, name).apply()
    }

    fun getUserName(): String = prefs.getString(KEY_USER_NAME, "SHIELD AI User") ?: "SHIELD AI User"

    fun setBackendUrl(url: String) {
        prefs.edit().putString(KEY_BACKEND_URL, url.trimEnd('/')).apply()
    }

    fun getBackendUrl(): String =
        prefs.getString(KEY_BACKEND_URL, DEFAULT_BACKEND_URL) ?: DEFAULT_BACKEND_URL

    fun setAiUrl(url: String) {
        prefs.edit().putString(KEY_AI_URL, url.trimEnd('/')).apply()
    }

    fun getAiUrl(): String =
        prefs.getString(KEY_AI_URL, DEFAULT_AI_URL) ?: DEFAULT_AI_URL

    fun clearSession() {
        prefs.edit().remove(KEY_JWT_TOKEN).remove(KEY_USER_NAME).apply()
    }

    companion object {
        private const val PREFS_NAME = "shield_ai_encrypted_prefs"
        private const val KEY_JWT_TOKEN = "jwt_token"
        private const val KEY_USER_NAME = "user_name"
        private const val KEY_BACKEND_URL = "backend_url"
        private const val KEY_AI_URL = "ai_url"

        const val DEFAULT_BACKEND_URL = "http://10.0.2.2:5000"
        const val DEFAULT_AI_URL = "http://10.0.2.2:8000"
    }
}
