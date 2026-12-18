package com.shieldai.companion

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import androidx.core.content.ContextCompat

/**
 * Optional front-camera helper for a separate "user_distress" signal.
 * Disabled by default. Camera permission is only requested when the user enables this option
 * and explicitly accepts the on-device privacy consent prompt.
 */
object OptionalFrontCameraHelper {

    const val CONSENT_TITLE = "Optional User Distress Camera"
    const val CONSENT_MESSAGE =
        "Enable front camera to detect signs of personal distress? " +
            "All frames are processed strictly in memory, never saved to disk, and never sent to a server."

    fun canUseFrontCamera(
        context: Context,
        optionEnabled: Boolean,
        userConsentGranted: Boolean
    ): Boolean {
        if (!optionEnabled || !userConsentGranted) return false
        return ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.CAMERA
        ) == PackageManager.PERMISSION_GRANTED
    }
}
