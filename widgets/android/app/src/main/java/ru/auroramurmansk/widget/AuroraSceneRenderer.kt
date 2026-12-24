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
        drawMoon(canvas, w, h, snap, cloud, dark)
        drawAurora(canvas, w, h, aurora, cloud, rng)
        drawClouds(canvas, w, h, cloud, dark, aurora)
        drawHills(canvas, w, h, dark, aurora, rng)
        drawPrecip(canvas, w, h, precipType, precipIntensity, rng)

        // Мягкая верхняя тень для идеальной читаемости текста на яркой буре
        val topShade = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = LinearGradient(
                0f, 0f, 0f, h * 0.42f,
                Color.argb(56, 5, 12, 24),
                Color.argb(0, 5, 12, 24),
                Shader.TileMode.CLAMP
            )
        }
        canvas.drawRect(0f, 0f, w, h * 0.42f, topShade)

        // Тонкая светящаяся окантовка карточки
        val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = 2f
            color = Color.argb(72, 126, 196, 220)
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
        val value = (kp?.takeIf { !it.isNaN() && !it.isInfinite() } ?: 0.0).coerceIn(0.0, 9.0).toFloat()

        val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(46, 255, 255, 255) }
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
                Color.parseColor("#1A3D66"),
                Color.parseColor("#2B5F92"),
                Color.parseColor("#4780B2")
            )
            dark == "twilight" -> intArrayOf(
                Color.parseColor("#111C3D"),
                Color.parseColor("#2D2859"),
                Color.parseColor("#543C64")
            )
            aurora >= 4 -> intArrayOf(
                Color.parseColor("#0B0E28"),
                Color.parseColor("#19224D"),
                Color.parseColor("#114149")
            )
            aurora >= 3 -> intArrayOf(
                Color.parseColor("#071226"),
                Color.parseColor("#0C3040"),
                Color.parseColor("#124A52")
            )
            aurora >= 1 -> intArrayOf(
                Color.parseColor("#071428"),
                Color.parseColor("#102D47"),
                Color.parseColor("#17425C")
            )
            else -> intArrayOf(
                Color.parseColor("#081428"),
                Color.parseColor("#12294A"),
                Color.parseColor("#1D4166")
            )
        }
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = LinearGradient(0f, 0f, 0f, h, colors, floatArrayOf(0f, 0.55f, 1f), Shader.TileMode.CLAMP)
        }
        canvas.drawRect(0f, 0f, w, h, paint)

        val glowCol = when {
            aurora >= 2 -> Color.argb(36, 53, 214, 232)
            dark == "twilight" -> Color.argb(36, 155, 123, 255)
            else -> Color.argb(36, 74, 136, 194)
        }
        canvas.drawOval(
            RectF(w * 0.12f, h * 0.48f, w * 1.02f, h * 1.0f),
            Paint(Paint.ANTI_ALIAS_FLAG).apply { color = glowCol }
        )
    }

    private fun drawMoon(canvas: Canvas, w: Float, h: Float, snap: WidgetSnapshot?, cloud: Int, dark: String) {
        if (snap == null || !snap.moonUp || dark == "light") return
        val cx = w * 0.66f
        val cy = h * 0.25f
        val r = if (w > 400f) 14f else 10f
        val dim = when {
            cloud > 80 -> 0.45f
            cloud > 45 -> 0.72f
            else -> 1f
        }
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        val mults = floatArrayOf(4.4f, 3.3f, 2.4f, 1.7f, 1.25f)
        mults.forEachIndexed { idx, m ->
            val a = ((0.035f + idx * 0.028f) * dim * 255f).toInt().coerceIn(0, 255)
            paint.color = Color.argb(a, 204, 230, 255)
            canvas.drawCircle(cx, cy, r * m, paint)
        }

        if (cloud < 85) {
            paint.color = Color.argb((240 * dim).toInt(), 242, 248, 255)
            canvas.drawCircle(cx, cy, r, paint)
            if (snap.moonIllum < 82) {
                val shift = (snap.moonIllum / 100f) * r * 1.45f * (if (snap.moonWaxing) -1f else 1f)
                paint.color = Color.argb(245, 13, 31, 58)
                canvas.drawCircle(cx + shift, cy, r, paint)
            }
        }
    }

    private fun drawStars(canvas: Canvas, w: Float, h: Float, cloud: Int, dark: String, rng: Random) {
        if (dark == "light") return
        val clear = max(0.08f, 1f - cloud / 105f)
        val twi = if (dark == "twilight") 0.5f else 1f
        val count = ((if (w > 400f) 90 else 48) * clear * twi).toInt()
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        for (i in 0 until count) {
            val x = rng.nextFloat() * w
            val y = rng.nextFloat() * h * 0.68f
            val r = 0.6f + rng.nextFloat() * 1.4f
            val alpha = ((0.28f + rng.nextFloat() * 0.68f) * clear * twi * 255f).toInt().coerceIn(0, 255)
            paint.color = Color.argb(alpha, 238, 247, 255)
            canvas.drawCircle(x, y, r, paint)
            if (i < 6 && clear > 0.45f) {
                paint.color = Color.argb((alpha * 0.28f).toInt(), 191, 226, 255)
                canvas.drawCircle(x, y, r * 3.2f, paint)
            }
        }
    }

    private fun drawAuroraWave(
        canvas: Canvas,
        w: Float,
        baseY: Float,
        amp: Float,
        heightUp: Float,
        colorHex: String,
        alpha: Float,
        phase: Float
    ) {
        val segs = 44
        val stepX = w / segs
        val ys = FloatArray(segs + 1)
        for (i in 0..segs) {
            val t = i.toFloat() / segs
            ys[i] = baseY + sin(t * 7.2f + phase) * amp + cos(t * 3.8f - phase * 0.7f) * (amp * 0.45f)
        }
        val baseColor = Color.parseColor(colorHex)
        val r = Color.red(baseColor)
        val g = Color.green(baseColor)
        val b = Color.blue(baseColor)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)

        val layers = arrayOf(
            floatArrayOf(1.45f, 0.16f, 0.14f),
            floatArrayOf(1.05f, 0.12f, 0.20f),
            floatArrayOf(0.70f, 0.08f, 0.26f),
            floatArrayOf(0.40f, 0.05f, 0.34f),
            floatArrayOf(0.16f, 0.03f, 0.46f)
        )
        for (l in layers) {
            val up = heightUp * l[0]
            val down = heightUp * l[1]
            val p = Path()
            p.moveTo(0f, ys[0] + down)
            for (i in 1..segs) p.lineTo(i * stepX, ys[i] + down)
            for (i in segs downTo 0) {
                val crest = 0.78f + 0.28f * sin(i * 0.32f + phase * 1.3f)
                p.lineTo(i * stepX, ys[i] - up * crest)
            }
            p.close()
            paint.color = Color.argb((alpha * l[2] * 255f).toInt().coerceIn(0, 255), r, g, b)
            canvas.drawPath(p, paint)
        }
    }

    private fun drawAurora(canvas: Canvas, w: Float, h: Float, strength: Int, cloud: Int, rng: Random) {
        if (strength <= 0) return
        val cloudDim = when {
            cloud > 80 -> 0.74f
            cloud > 45 -> 0.88f
            else -> 1f
        }
        val p1 = rng.nextFloat() * 6.28f
        val p2 = rng.nextFloat() * 6.28f

        when {
            strength >= 4 -> {
                drawAuroraWave(canvas, w, h * 0.34f, h * 0.06f, h * 0.34f, "#FF6FAE", 0.46f * cloudDim, p2 + 1.2f)
                drawAuroraWave(canvas, w, h * 0.44f, h * 0.07f, h * 0.36f, "#9B7BFF", 0.56f * cloudDim, p1 + 0.7f)
                drawAuroraWave(canvas, w, h * 0.54f, h * 0.06f, h * 0.30f, "#35D6E8", 0.62f * cloudDim, p2)
                drawAuroraWave(canvas, w, h * 0.62f, h * 0.05f, h * 0.22f, "#4DFFB8", 0.78f * cloudDim, p1)
            }
            strength == 3 -> {
                drawAuroraWave(canvas, w, h * 0.42f, h * 0.06f, h * 0.32f, "#9B7BFF", 0.42f * cloudDim, p2 + 0.6f)
                drawAuroraWave(canvas, w, h * 0.53f, h * 0.06f, h * 0.28f, "#35D6E8", 0.52f * cloudDim, p1 + 0.2f)
                drawAuroraWave(canvas, w, h * 0.61f, h * 0.05f, h * 0.20f, "#4DFFB8", 0.70f * cloudDim, p1)
            }
            strength == 2 -> {
                drawAuroraWave(canvas, w, h * 0.52f, h * 0.05f, h * 0.24f, "#35D6E8", 0.38f * cloudDim, p2)
                drawAuroraWave(canvas, w, h * 0.60f, h * 0.04f, h * 0.18f, "#4DFFB8", 0.56f * cloudDim, p1)
            }
            else -> {
                drawAuroraWave(canvas, w, h * 0.62f, h * 0.04f, h * 0.15f, "#4DFFB8", 0.36f * cloudDim, p1)
            }
        }
    }

    private fun drawClouds(canvas: Canvas, w: Float, h: Float, cloud: Int, dark: String, aurora: Int) {
        if (cloud < 35) return
        val k = min(1f, (cloud - 30f) / 70f)
        val topHex = when {
            dark == "light" -> "#EEF6FF"
            aurora >= 2 -> "#6EE8D8"
            else -> "#8CB8E4"
        }
        val bodyHex = if (dark == "light") "#C8DDF0" else "#193354"
        val topBase = Color.parseColor(topHex)
        val bodyBase = Color.parseColor(bodyHex)
        val topPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb((0.07f * k * 255f).toInt().coerceIn(0, 255), Color.red(topBase), Color.green(topBase), Color.blue(topBase))
        }
        val bodyPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.argb((0.14f * k * 255f).toInt().coerceIn(0, 255), Color.red(bodyBase), Color.green(bodyBase), Color.blue(bodyBase))
        }

        val puffs = arrayOf(
            floatArrayOf(-0.08f, 0.04f, 0.34f, 0.20f),
            floatArrayOf(0.12f, -0.02f, 0.36f, 0.22f),
            floatArrayOf(0.36f, 0.03f, 0.38f, 0.21f),
            floatArrayOf(0.58f, -0.03f, 0.36f, 0.22f),
            floatArrayOf(0.76f, 0.05f, 0.34f, 0.20f),
            floatArrayOf(0.02f, 0.14f, 0.38f, 0.19f),
            floatArrayOf(0.28f, 0.16f, 0.42f, 0.18f),
            floatArrayOf(0.56f, 0.14f, 0.40f, 0.19f),
            floatArrayOf(0.78f, 0.18f, 0.32f, 0.17f)
        )
        val limit = if (cloud >= 75) puffs.size else 5
        for (i in 0 until limit) {
            val b = puffs[i]
            val x = w * b[0]
            val y = h * b[1]
            val rw = w * b[2]
            val rh = h * b[3]
            canvas.drawOval(RectF(x, y - 4f, x + rw, y - 4f + rh), topPaint)
            canvas.drawOval(RectF(x + 6f, y + 5f, x + 6f + rw * 0.92f, y + 5f + rh * 0.86f), bodyPaint)
        }
    }

    private fun drawPrecip(canvas: Canvas, w: Float, h: Float, type: String, rawIntensity: Int, rng: Random) {
        if (type == "none" || rawIntensity <= 0) return
        val intensity = rawIntensity.coerceIn(1, 3)
        val scale = if (w > 400f) 1.35f else 1f
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)

        when (type) {
            "snow" -> {
                val counts = intArrayOf(0, 26, 58, 108)
                val count = (counts[intensity] * scale).toInt()
                for (i in 0 until count) {
                    val x = rng.nextFloat() * w
                    val y = rng.nextFloat() * h * 0.94f
                    val depth = rng.nextFloat()
                    val r = 1.0f + depth * (if (intensity == 3) 2.5f else 1.9f)
                    val textFade = if (y < h * 0.46f) 0.58f else 1f
                    val alpha = (0.28f + depth * 0.58f) * textFade
                    paint.color = Color.argb((alpha * 0.24f * 255f).toInt().coerceIn(0, 255), 232, 244, 255)
                    canvas.drawCircle(x, y, r * 2.1f, paint)
                    paint.color = Color.argb((alpha * 255f).toInt().coerceIn(0, 255), 255, 255, 255)
                    canvas.drawCircle(x, y, r, paint)
                }
                if (intensity == 3) {
                    paint.color = Color.argb(30, 223, 240, 255)
                    canvas.drawOval(RectF(-w * 0.1f, h * 0.68f, w * 1.1f, h * 0.94f), paint)
                }
            }
            "rain" -> {
                val counts = intArrayOf(0, 28, 60, 100)
                val count = (counts[intensity] * scale).toInt()
                paint.style = Paint.Style.STROKE
                paint.strokeWidth = if (intensity == 3) 1.8f else 1.3f
                for (i in 0 until count) {
                    val x = rng.nextFloat() * w
                    val y = rng.nextFloat() * h * 0.9f
                    val len = 8f + rng.nextFloat() * (intensity * 5f)
                    val fade = if (y < h * 0.45f) 0.6f else 1f
                    val alpha = ((0.22f + rng.nextFloat() * 0.38f) * fade * 255f).toInt().coerceIn(0, 255)
                    paint.color = Color.argb(alpha, 176, 220, 255)
                    canvas.drawLine(x, y, x - len * 0.24f, y + len, paint)
                }
            }
            "fog" -> {
                val alpha = if (intensity >= 2) 56 else 36
                paint.color = Color.argb(alpha, 213, 230, 247)
                canvas.drawOval(RectF(-w * 0.2f, h * 0.56f, w * 1.2f, h * 0.82f), paint)
                canvas.drawOval(RectF(-w * 0.1f, h * 0.66f, w * 1.1f, h * 0.88f), paint)
            }
        }
    }

    private fun drawHills(canvas: Canvas, w: Float, h: Float, dark: String, aurora: Int, rng: Random) {
        val far = Path().apply {
            moveTo(0f, h)
            lineTo(0f, h * 0.74f)
            cubicTo(w * 0.13f, h * 0.64f, w * 0.25f, h * 0.71f, w * 0.36f, h * 0.67f)
            cubicTo(w * 0.50f, h * 0.61f, w * 0.63f, h * 0.74f, w * 0.75f, h * 0.72f)
            cubicTo(w * 0.86f, h * 0.68f, w * 0.94f, h * 0.64f, w, h * 0.66f)
            lineTo(w, h)
            close()
        }
        val farColor = if (dark == "light") Color.argb(215, 28, 56, 87) else Color.argb(218, 15, 34, 59)
        canvas.drawPath(far, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = farColor })

        val ridge = Path().apply {
            moveTo(0f, h * 0.74f)
            cubicTo(w * 0.13f, h * 0.64f, w * 0.25f, h * 0.71f, w * 0.36f, h * 0.67f)
            cubicTo(w * 0.50f, h * 0.61f, w * 0.63f, h * 0.74f, w * 0.75f, h * 0.72f)
            cubicTo(w * 0.86f, h * 0.68f, w * 0.94f, h * 0.64f, w, h * 0.66f)
        }
        val ridgeCol = if (aurora >= 2) Color.argb(72, 77, 255, 184) else Color.argb(72, 124, 196, 255)
        canvas.drawPath(ridge, Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = 2f
            color = ridgeCol
        })

        val near = Path().apply {
            moveTo(0f, h)
            lineTo(0f, h * 0.82f)
            cubicTo(w * 0.18f, h * 0.75f, w * 0.31f, h * 0.83f, w * 0.45f, h * 0.79f)
            cubicTo(w * 0.66f, h * 0.72f, w * 0.84f, h * 0.82f, w, h * 0.78f)
            lineTo(w, h)
            close()
        }
        canvas.drawPath(near, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = Color.argb(235, 6, 13, 25) })

        if (dark != "light") {
            val lights = if (w > 500f) 14 else 7
            val lp = Paint(Paint.ANTI_ALIAS_FLAG)
            for (i in 0 until lights) {
                val lx = w * (0.08f + rng.nextFloat() * 0.84f)
                val ly = h * (0.78f + rng.nextFloat() * 0.05f)
                val lr = 1.1f + rng.nextFloat() * 1.2f
                lp.color = Color.argb(((0.45f + rng.nextFloat() * 0.4f) * 255f).toInt(), 255, 213, 138)
                canvas.drawCircle(lx, ly, lr, lp)
            }
        }
    }
}
