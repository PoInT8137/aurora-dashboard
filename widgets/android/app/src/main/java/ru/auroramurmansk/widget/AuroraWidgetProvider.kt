package ru.auroramurmansk.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.widget.RemoteViews
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

open class AuroraWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        AuroraWidgetWorker.schedulePeriodic(context)
        AuroraWidgetWorker.runNow(context)
    }

    override fun onEnabled(context: Context) {
        AuroraWidgetWorker.schedulePeriodic(context)
    }

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        for (id in appWidgetIds) {
            AuroraApi.removeWidget(context, id)
        }
    }

    override fun onDisabled(context: Context) {
        val manager = AppWidgetManager.getInstance(context)
        val mCount = manager.getAppWidgetIds(ComponentName(context, AuroraWidgetProvider::class.java)).size
        val sCount = manager.getAppWidgetIds(ComponentName(context, AuroraSmallWidgetProvider::class.java)).size
        if (mCount + sCount == 0) {
            AuroraWidgetWorker.cancelPeriodic(context)
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == ACTION_REFRESH) {
            AuroraWidgetWorker.runNow(context)
        }
    }

    private data class Strings(
        val clouds: String,
        val threshold: String,
        val cached: String,
        val noData: String,
        val noDataHint: String
    )

    companion object {
        const val ACTION_REFRESH = "ru.auroramurmansk.widget.ACTION_REFRESH"

        private val I18N = mapOf(
            "ru" to Strings("Облака", "порог Kp", "кэш", "Нет данных", "Проверьте сеть и нажмите"),
            "en" to Strings("Clouds", "thr Kp", "cache", "No data", "Check network and tap"),
            "zh" to Strings("云量", "阈值 Kp", "缓存", "暂无数据", "请检查网络并点击")
        )

        fun updateWidget(
            context: Context,
            manager: AppWidgetManager,
            appWidgetId: Int,
            isSmall: Boolean,
            prefetched: FetchResult? = null
        ) {
            val pointId = AuroraApi.getPoint(context, appWidgetId)
            val lang = AuroraApi.getLang(context, appWidgetId)
            val str = I18N[lang] ?: I18N["ru"]!!
            try {
                val res = prefetched ?: AuroraApi.fetch(context, pointId, lang)
                val snap = res.snap
                val offline = res.offline
                val layoutId = if (isSmall) R.layout.widget_aurora_small else R.layout.widget_aurora
                val views = RemoteViews(context.packageName, layoutId)

                // Безопасный размер Bitmap (<< лимита Binder 1 МБ: ~450 КБ Medium, ~270 КБ Small)
                val sceneW = if (isSmall) 260 else 480
                val sceneH = if (isSmall) 260 else 240
                val sceneBmp = AuroraSceneRenderer.renderScene(snap, sceneW, sceneH, 28f)
                views.setImageViewBitmap(R.id.widget_scene_bg, sceneBmp)

                val barBmp = AuroraSceneRenderer.renderKpBar(
                    snap?.kp,
                    snap?.kpThreshold,
                    if (isSmall) 200 else 280,
                    16
                )
                views.setImageViewBitmap(R.id.widget_kp_bar, barBmp)

                val accentColor = when {
                    snap == null -> Color.parseColor("#7CC4FF")
                    snap.dark == "light" -> Color.parseColor("#B8DCFF")
                    snap.level == "high" -> Color.parseColor("#4DFFB8")
                    snap.level == "mid" -> Color.parseColor("#FFD166")
                    else -> Color.parseColor("#7CC4FF")
                }

                views.setTextColor(R.id.widget_status, accentColor)
                views.setTextColor(R.id.widget_kp_value, accentColor)
                views.setTextViewText(R.id.widget_cloud_label, str.clouds)

                if (snap == null) {
                    views.setTextViewText(R.id.widget_city, AuroraApi.pointLabel(pointId, lang))
                    views.setTextViewText(R.id.widget_weather_badge, "--°")
                    views.setTextViewText(R.id.widget_status, str.noData)
                    views.setTextViewText(R.id.widget_kp_value, "-")
                    views.setTextViewText(R.id.widget_cloud_value, "-")
                    if (!isSmall) {
                        views.setTextViewText(R.id.widget_hint, str.noDataHint)
                        views.setTextViewText(R.id.widget_weather_label, "")
                        views.setTextViewText(R.id.widget_time, "")
                        views.setTextViewText(R.id.widget_threshold, "")
                        views.setTextViewText(R.id.widget_bz_value, "-")
                    }
                } else {
                    val cityLine = if (!isSmall && snap.reports > 0) {
                        "${snap.pointName} · 👁 ${snap.reports}"
                    } else {
                        snap.pointName
                    }
                    views.setTextViewText(R.id.widget_city, cityLine)
                    views.setTextViewText(R.id.widget_weather_badge, formatWeatherBadge(snap))
                    views.setTextViewText(R.id.widget_status, snap.status)
                    views.setTextViewText(R.id.widget_kp_value, formatNum(snap.kp, lang))
                    views.setTextViewText(R.id.widget_cloud_value, snap.cloud?.let { "$it%" } ?: "-")

                    if (!isSmall) {
                        views.setTextViewText(R.id.widget_hint, snap.hint)
                        views.setTextViewText(R.id.widget_weather_label, snap.weatherLabel)
                        val cacheMark = if (offline || snap.stale) " · ${str.cached}" else ""
                        views.setTextViewText(R.id.widget_time, formatTime(snap.updatedAt) + cacheMark)
                        val thrStr = snap.kpThreshold?.let { "${str.threshold} ${formatNum(it, lang)}" } ?: ""
                        views.setTextViewText(R.id.widget_threshold, thrStr)
                        val bzSouth = snap.bz != null && snap.bz <= -5.0
                        val arrow = if (bzSouth) "↓" else if (snap.bz != null) "↑" else ""
                        views.setTextViewText(R.id.widget_bz_value, arrow + formatNum(snap.bz, lang))
                        views.setTextColor(
                            R.id.widget_bz_value,
                            if (bzSouth) Color.parseColor("#4DFFB8") else Color.WHITE
                        )
                    }
                }

                val targetUrl = snap?.url?.takeIf { it.startsWith("https://") }
                    ?: "https://auroramurmansk.ru/#point=$pointId"
                val openIntent = Intent(Intent.ACTION_VIEW, Uri.parse(targetUrl))
                val openPending = PendingIntent.getActivity(
                    context,
                    appWidgetId,
                    openIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                views.setOnClickPendingIntent(R.id.widget_root, openPending)

                if (!isSmall) {
                    val refreshIntent = Intent(context, AuroraWidgetProvider::class.java).apply {
                        action = ACTION_REFRESH
                    }
                    val refreshPending = PendingIntent.getBroadcast(
                        context,
                        appWidgetId + 10_000,
                        refreshIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                    )
                    // Вся правая колонка погоды и времени служит удобной кнопкой обновления (>= 48dp)
                    views.setOnClickPendingIntent(R.id.widget_weather_box, refreshPending)
                }

                manager.updateAppWidget(appWidgetId, views)
            } catch (e: Exception) {
                AuroraApi.reportBug(
                    context,
                    pointId,
                    "render_error: ${e.message ?: e.javaClass.simpleName}",
                    e.stackTraceToString().take(800)
                )
            }
        }

        private fun formatWeatherBadge(snap: WidgetSnapshot): String {
            val icon = when {
                snap.precipType == "snow" -> "❄"
                snap.precipType == "rain" -> "💧"
                snap.precipType == "fog" -> "🌫"
                snap.dark == "light" -> "☀"
                else -> "☾"
            }
            val t = snap.temp?.let { (if (it > 0) "+$it" else "$it") + "°" } ?: "--°"
            return "$icon $t"
        }

        private fun formatNum(v: Double?, lang: String): String {
            if (v == null || v.isNaN() || v.isInfinite()) return "-"
            val s = String.format(Locale.US, "%.1f", v)
            return if (lang == "ru") s.replace('.', ',') else s
        }

        private fun formatTime(ms: Long): String {
            if (ms <= 0L) return ""
            return SimpleDateFormat("HH:mm", Locale.US).format(Date(ms))
        }
    }
}

class AuroraSmallWidgetProvider : AuroraWidgetProvider()
