package com.shieldai.companion

import android.graphics.Bitmap
import kotlin.math.hypot
import kotlin.math.roundToInt

/**
 * On-device Face Authenticity bridge & fusion helper (mirrors face-authenticity-analyzer/config.json).
 * Frames are processed strictly in memory and never persisted or uploaded.
 */
object FaceAuthenticityBridge {

    @Volatile
    var enabled: Boolean = true

    @Volatile
    var lastFaceRiskScore: Int = 0

    @Volatile
    var lastEmblemRiskScore: Int = 0

    @Volatile
    var lastReasonTags: List<String> = emptyList()

    private const val FUSION_WEIGHT = 0.18
    private const val MIN_SCAM_SCORE_TO_FUSE = 30

    fun onSampledBitmap(bitmap: Bitmap) {
        if (!enabled || bitmap.isRecycled) return
        // Hook for MediaPipe FaceLandmarker.detect(BitmapImageBuilder(bitmap).build())
        // Frame is recycled immediately by ScreenCaptureService after this call returns.
    }

    fun computeEar(eyePoints: List<Pair<Double, Double>>): Double {
        if (eyePoints.size != 6) return 0.0
        val v1 = hypot(eyePoints[1].first - eyePoints[5].first, eyePoints[1].second - eyePoints[5].second)
        val v2 = hypot(eyePoints[2].first - eyePoints[4].first, eyePoints[2].second - eyePoints[4].second)
        val h = hypot(eyePoints[0].first - eyePoints[3].first, eyePoints[0].second - eyePoints[3].second)
        return if (h <= 1e-6) 0.0 else (v1 + v2) / (2.0 * h)
    }

    fun fuseRiskScores(baseCoercionScore: Int, faceRiskScore: Int): Int {
        val base = baseCoercionScore.coerceIn(0, 100)
        val face = faceRiskScore.coerceIn(0, 100)
        if (base < MIN_SCAM_SCORE_TO_FUSE) return base
        return (base + (face * FUSION_WEIGHT).roundToInt()).coerceIn(0, 100)
    }
}
