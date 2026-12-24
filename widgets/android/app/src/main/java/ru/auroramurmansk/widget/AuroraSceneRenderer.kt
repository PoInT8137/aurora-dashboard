package ru.auroramurmansk.widget

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.graphics.Shader
import java.util.Random
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin

object AuroraSceneRenderer {

    fun renderScene(snap: WidgetSnapshot?, width: Int, height: Int, cornerRadiusPx: Float): Bitmap {
        val bmp = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val w = width.toFloat()
        val h = height.toFloat()

        // Закруглённая маска самого виджета
        val clipPath = Path().apply {
            addRoundRect(RectF(0f, 0f, w, h), cornerRadiusPx, cornerRadiusPx, Path.Direction.CW)
        }
        canvas.save()
        canvas.clipPath(clipPath)

        val dark = snap?.dark ?: "full"
        val cloud = snap?.cloud ?: 50
        val aurora = snap?.aurora ?: 0
        val precipType = snap?.precipType ?: "none"
        val precipIntensity = snap?.precipIntensity ?: 0
        val seed = ((snap?.updatedAt ?: System.currentTimeMillis()) / (15L * 60L * 1000L))
        val rng = Random(seed)

        drawSky(canvas, w, h, dark, aurora)
        drawStars(canvas, w, h, cloud, dark, rng)
        drawAurora(canvas, w, h, aurora, cloud, rng)
        drawCloudHaze(canvas, w, h, cloud, dark)
        drawPrecip(canvas, w, h, precipType, precipIntensity, rng)
        drawHills(canvas, w, h, dark)

        // Мягкое затемнение сверху для чёткости заголовка
        val topShade = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = LinearGradient(
                0f, 0f, 0f, h * 0.42f,
                Color.argb(80, 4, 9, 20),
                Color.argb(0, 4, 9, 20),
                Shader.TileMode.CLAMP
            )
        }
        canvas.drawRect(0f, 0f, w, h * 0.42f, topShade)

        // Тонкая внутренняя рамка карточки
        val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = 2f
            color = Color.argb(50, 120, 190, 200)
        }
        canvas.drawRoundRect(RectF(1f, 1f, w - 1f, h - 1f), cornerRadiusPx, cornerRadiusPx, borderPaint)

        canvas.restore()
        return bmp
    }

    fun renderKpBar(kp: Double?, threshold: Double?, width: Int, height: Int): Bitmap {
        val bmp = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val w = width.toFloat()
        val h = height.toFloat()
        val segs = 9
        val gap = 6f
        val segW = (w - gap * (segs - 1)) / segs
        val barY = h * 0.2f
        val barH = h * 0.6f
        val radius = barH / 2f
        val value = (kp ?: 0.0).coerceIn(0.0, 9.0).toFloat()

        val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(40, 255, 255, 255) }
        val fgPaint = Paint(Paint.ANTI_ALIAS_FLAG)

        for (i in 0 until segs) {
            val x = i * (segW + gap)
            canvas.drawRoundRect(RectF(x, barY, x + segW, barY + barH), radius, radius, bgPaint)
            val fill = (value - i).coerceIn(0f, 1f)
            if (fill > 0f) {
                fgPaint.color = when {
                    i >= 6 -> Color.parseColor("#FF6FAE")
                    i >= 4 -> Color.parseColor("#9B7BFF")
                    i >= 2 -> Color.parseColor("#4DFFB8")
                    else -> Color.parseColor("#35D6E8")
                }
                val fw = max(barH, segW * fill)
                canvas.drawRoundRect(RectF(x, barY, x + fw, barY + barH), radius, radius, fgPaint)
            }
        }

        if (threshold != null && threshold > 0.0 && threshold < 9.0) {
            val tx = (threshold.toFloat() / 9f) * w
            val tickPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(235, 255, 255, 255) }
            canvas.drawRect(tx - 1.5f, 0f, tx + 1.5f, h, tickPaint)
        }
        return bmp
    }

    private fun drawSky(canvas: Canvas, w: Float, h: Float, dark: String, aurora: Int) {
        val colors = when {
            dark == "light" -> intArrayOf(
                Color.parseColor("#173252"),
                Color.parseColor("#234A73"),
                Color.parseColor("#2D5C88")
            )
            dark == "twilight" -> intArrayOf(
                Color.parseColor("#0B1630"),
                Color.parseColor("#1E214A"),
                Color.parseColor("#352A4C")
            )
            aurora >= 3 -> intArrayOf(
                Color.parseColor("#040C16"),
                Color.parseColor("#072227"),
                Color.parseColor("#081322")
            )
            aurora >= 1 -> intArrayOf(
                Color.parseColor("#050C17"),
                Color.parseColor("#0A1D2D"),
                Color.parseColor("#09111F")
            )
            else -> intArrayOf(
                Color.parseColor("#050A13"),
                Color.parseColor("#0B1424"),
                Color.parseColor("#080E1A")
            )
        }
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = LinearGradient(0f, 0f, 0f, h, colors, floatArrayOf(0f, 0.55f, 1f), Shader.TileMode.CLAMP)
        }
        canvas.drawRect(0f, 0f, w, h, paint)
    }

    private fun drawStars(canvas: Canvas, w: Float, h: Float, cloud: Int, dark: String, rng: Random) {
        if (dark == "light") return
        val clear = max(0f, 1f - cloud / 100f)
        val twi = if (dark == "twilight") 0.45f else 1f
        val count = ((if (w > 500f) 75 else 40) * clear * twi).toInt()
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        for (i in 0 until count) {
            val x = rng.nextFloat() * w
            val y = rng.nextFloat() * h * 0.68f
            val r = 0.8f + rng.nextFloat() * 1.8f
            val alpha = ((0.25f + rng.nextFloat() * 0.65f) * clear * twi * 255f).toInt().coerceIn(0, 255)
            paint.color = Color.argb(alpha, 232, 244, 255)
            canvas.drawCircle(x, y, r, paint)
        }
    }

    private fun drawAuroraRibbon(
        canvas: Canvas,
        w: Float,
        baseY: Float,
        amp: Float,
        thickness: Float,
        colorHex: String,
        alpha: Float,
        phase: Float,
        verticalRays: Boolean
    ) {
        val segs = 28
        val stepX = w / segs
        val baseColor = Color.parseColor(colorHex)
        val r = Color.red(baseColor)
        val g = Color.green(baseColor)
        val b = Color.blue(baseColor)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)

        if (verticalRays) {
            paint.color = Color.argb((alpha * 0.30f * 255f).toInt().coerceIn(0, 255), r, g, b)
            for (i in 0..segs) {
                val x = i * stepX
                val wave = sin(i * 0.36f + phase) * amp + cos(i * 0.19f - phase) * (amp * 0.45f)
                val y = baseY + wave
                val rayH = thickness * (1.2f + 0.6f * abs(sin(i * 0.7f + phase)))
                canvas.drawRect(x - stepX * 0.32f, y - rayH, x + stepX * 0.32f, y, paint)
            }
        }

        val outerAlpha = (alpha * 0.42f * 255f).toInt().coerceIn(0, 255)
        val innerAlpha = (alpha * 0.72f * 255f).toInt().coerceIn(0, 255)
        for (i in 0..segs) {
            val x = i * stepX
            val wave = sin(i * 0.36f + phase) * amp + cos(i * 0.19f - phase) * (amp * 0.45f)
            val y = baseY + wave
            val rx = stepX * 1.35f
            val ry = thickness * (0.65f + 0.35f * sin(i * 0.45f + phase))
            paint.color = Color.argb(outerAlpha, r, g, b)
            canvas.drawOval(RectF(x - rx, y - ry, x + rx, y + ry), paint)
            paint.color = Color.argb(innerAlpha, r, g, b)
            canvas.drawOval(RectF(x - rx * 0.65f, y - ry * 0.45f, x + rx * 0.65f, y + ry * 0.45f), paint)
        }
    }

    private fun drawAurora(canvas: Canvas, w: Float, h: Float, strength: Int, cloud: Int, rng: Random) {
        if (strength <= 0) return
        val cloudDim = when {
            cloud > 75 -> 0.55f
            cloud > 45 -> 0.78f
            else -> 1f
        }
        val p1 = rng.nextFloat() * 6.28f
        val p2 = rng.nextFloat() * 6.28f

        when {
            strength >= 4 -> {
                drawAuroraRibbon(canvas, w, h * 0.22f, h * 0.08f, h * 0.16f, "#FF6FAE", 0.24f * cloudDim, p2 + 1.1f, true)
                drawAuroraRibbon(canvas, w, h * 0.30f, h * 0.09f, h * 0.20f, "#9B7BFF", 0.34f * cloudDim, p1 + 0.6f, true)
                drawAuroraRibbon(canvas, w, h * 0.42f, h * 0.08f, h * 0.18f, "#35D6E8", 0.38f * cloudDim, p2, true)
                drawAuroraRibbon(canvas, w, h * 0.50f, h * 0.07f, h * 0.15f, "#4DFFB8", 0.48f * cloudDim, p1, true)
            }
            strength == 3 -> {
                drawAuroraRibbon(canvas, w, h * 0.28f, h * 0.08f, h * 0.16f, "#9B7BFF", 0.26f * cloudDim, p2 + 0.5f, true)
                drawAuroraRibbon(canvas, w, h * 0.40f, h * 0.08f, h * 0.16f, "#35D6E8", 0.30f * cloudDim, p1 + 0.2f, true)
                drawAuroraRibbon(canvas, w, h * 0.48f, h * 0.06f, h * 0.13f, "#4DFFB8", 0.42f * cloudDim, p1, true)
            }
            strength == 2 -> {
                drawAuroraRibbon(canvas, w, h * 0.38f, h * 0.07f, h * 0.14f, "#35D6E8", 0.22f * cloudDim, p2, false)
                drawAuroraRibbon(canvas, w, h * 0.47f, h * 0.06f, h * 0.12f, "#4DFFB8", 0.34f * cloudDim, p1, true)
            }
            else -> {
                drawAuroraRibbon(canvas, w, h * 0.52f, h * 0.05f, h * 0.10f, "#4DFFB8", 0.20f * cloudDim, p1, false)
            }
        }
    }

    private fun drawCloudHaze(canvas: Canvas, w: Float, h: Float, cloud: Int, dark: String) {
        if (cloud < 45) return
        val k = min(1f, (cloud - 40f) / 60f)
        val base = if (dark == "light") Color.parseColor("#D8E6F5") else Color.parseColor("#1B2B44")
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb((0.28f * k * 255f).toInt().coerceIn(0, 255), Color.red(base), Color.green(base), Color.blue(base))
        }
        canvas.drawOval(RectF(-w * 0.1f, -h * 0.12f, w * 0.65f, h * 0.33f), paint)
        canvas.drawOval(RectF(w * 0.35f, -h * 0.08f, w * 1.15f, h * 0.34f), paint)
    }

    private fun drawPrecip(canvas: Canvas, w: Float, h: Float, type: String, rawIntensity: Int, rng: Random) {
        if (type == "none" || rawIntensity <= 0) return
        val intensity = rawIntensity.coerceIn(1, 3)
        val scale = if (w > 500f) 1.45f else 1f
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)

        when (type) {
            "snow" -> {
                val counts = intArrayOf(0, 18, 44, 86)
                val count = (counts[intensity] * scale).toInt()
                val streakPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
                for (i in 0 until count) {
                    val x = rng.nextFloat() * w
                    val y = rng.nextFloat() * h * 0.92f
                    val depth = rng.nextFloat()
                    val r = 1.2f + depth * (if (intensity == 3) 3.4f else 2.5f)
                    val alpha = 0.28f + depth * 0.62f

                    if (intensity == 3 && depth > 0.55f) {
                        streakPaint.color = Color.argb((alpha * 0.5f * 255f).toInt().coerceIn(0, 255), 238, 247, 255)
                        streakPaint.strokeWidth = r * 0.85f
                        canvas.drawLine(x, y, x - r * 2.2f, y + r * 2.6f, streakPaint)
                    }
                    paint.color = Color.argb((alpha * 0.35f * 255f).toInt().coerceIn(0, 255), 255, 255, 255)
                    canvas.drawCircle(x, y, r * 1.6f, paint)
                    paint.color = Color.argb((alpha * 255f).toInt().coerceIn(0, 255), 255, 255, 255)
                    canvas.drawCircle(x, y, r, paint)
                }
            }
            "rain" -> {
                val counts = intArrayOf(0, 22, 48, 84)
                val count = (counts[intensity] * scale).toInt()
                paint.style = Paint.Style.STROKE
                paint.strokeWidth = if (intensity == 3) 2.2f else 1.5f
                for (i in 0 until count) {
                    val x = rng.nextFloat() * w
                    val y = rng.nextFloat() * h * 0.9f
                    val len = 10f + rng.nextFloat() * (intensity * 6f)
                    val alpha = ((0.25f + rng.nextFloat() * 0.42f) * 255f).toInt().coerceIn(0, 255)
                    paint.color = Color.argb(alpha, 165, 214, 255)
                    canvas.drawLine(x, y, x - len * 0.28f, y + len, paint)
                }
            }
            "fog" -> {
                val alpha = if (intensity >= 2) 60 else 36
                paint.color = Color.argb(alpha, 203, 220, 237)
                canvas.drawOval(RectF(-w * 0.2f, h * 0.56f, w * 1.2f, h * 0.82f), paint)
                canvas.drawOval(RectF(-w * 0.1f, h * 0.66f, w * 1.1f, h * 0.88f), paint)
            }
        }
    }

    private fun drawHills(canvas: Canvas, w: Float, h: Float, dark: String) {
        val far = Path().apply {
            moveTo(0f, h)
            lineTo(0f, h * 0.78f)
            cubicTo(w * 0.14f, h * 0.68f, w * 0.26f, h * 0.75f, w * 0.38f, h * 0.72f)
            cubicTo(w * 0.52f, h * 0.66f, w * 0.64f, h * 0.77f, w * 0.76f, h * 0.75f)
            cubicTo(w * 0.86f, h * 0.72f, w * 0.94f, h * 0.68f, w, h * 0.70f)
            lineTo(w, h)
            close()
        }
        val farColor = if (dark == "light") Color.argb(190, 18, 38, 61) else Color.argb(195, 10, 20, 38)
        canvas.drawPath(far, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = farColor })

        val near = Path().apply {
            moveTo(0f, h)
            lineTo(0f, h * 0.84f)
            cubicTo(w * 0.18f, h * 0.78f, w * 0.30f, h * 0.85f, w * 0.45f, h * 0.81f)
            cubicTo(w * 0.66f, h * 0.75f, w * 0.84f, h * 0.84f, w, h * 0.80f)
            lineTo(w, h)
            close()
        }
        canvas.drawPath(near, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(235, 5, 10, 20) })
    }
}
