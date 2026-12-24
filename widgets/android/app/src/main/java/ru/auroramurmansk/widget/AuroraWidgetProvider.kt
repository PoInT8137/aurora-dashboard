package ru.auroramurmansk.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.view.View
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

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        if (intent.action == ACTION_REFRESH) {
            AuroraWidgetWorker.runNow(context)
        }
    }

    companion object {
        const val ACTION_REFRESH = "ru.auroramurmansk.widget.ACTION_REFRESH"

        fun updateWidget(context: Context, manager: AppWidgetManager, appWidgetId: Int, isSmall: Boolean) {
            val pointId = AuroraApi.getPoint(context, appWidgetId)
            val lang = AuroraApi.getLang(context, appWidgetId)
            val (snap, offline) = AuroraApi.fetch(context, pointId, lang)

            val layoutId = if (isSmall) R.layout.widget_aurora_small else R.layout.widget_aurora
            val views = RemoteViews(context.packageName, layoutId)

            val level = snap?.level ?: "low"
            val bgRes = when (level) {
                "high" -> R.drawable.bg_widget_high
                "mid" -> R.drawable.bg_widget_mid
                else -> R.drawable.bg_widget_low
            }
            val accentColor = when (level) {
                "high" -> Color.parseColor("#34D399")
                "mid" -> Color.parseColor("#F5B942")
                else -> Color.parseColor("#7AA2D4")
            }

            views.setInt(R.id.widget_root, "setBackgroundResource", bgRes)
            views.setTextColor(R.id.widget_status, accentColor)
            views.setTextColor(R.id.widget_kp_value, accentColor)

            if (snap == null) {
                views.setTextViewText(R.id.widget_city, pointId)
                views.setTextViewText(R.id.widget_status, context.getString(R.string.no_data))
                views.setTextViewText(R.id.widget_time, "")
                views.setTextViewText(R.id.widget_kp_value, "-")
                views.setTextViewText(R.id.widget_cloud_value, "-")
                if (!isSmall) {
                    views.setTextViewText(R.id.widget_hint, context.getString(R.string.no_data_hint))
                    views.setTextViewText(R.id.widget_bz_value, "-")
                    views.setViewVisibility(R.id.widget_reports_box, View.GONE)
                }
            } else {
                views.setTextViewText(R.id.widget_city, snap.pointName)
                views.setTextViewText(R.id.widget_status, snap.status)
                val timeStr = formatTime(snap.updatedAt) + if (offline || snap.stale) " *" else ""
                views.setTextViewText(R.id.widget_time, timeStr)
                views.setTextViewText(R.id.widget_kp_value, formatNum(snap.kp, lang))
                views.setTextViewText(R.id.widget_cloud_value, snap.cloud?.let { "$it%" } ?: "-")

                if (!isSmall) {
                    views.setTextViewText(R.id.widget_hint, snap.hint)
                    views.setTextViewText(R.id.widget_bz_value, formatNum(snap.bz, lang))
                    if (snap.reports > 0) {
                        views.setViewVisibility(R.id.widget_reports_box, View.VISIBLE)
                        views.setTextViewText(R.id.widget_reports_value, snap.reports.toString())
                    } else {
                        views.setViewVisibility(R.id.widget_reports_box, View.GONE)
                    }
                }
            }

            val targetUrl = snap?.url ?: "https://auroramurmansk.ru/#point=$pointId"
            val openIntent = Intent(Intent.ACTION_VIEW, Uri.parse(targetUrl))
            val openPending = PendingIntent.getActivity(
                context,
                appWidgetId,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widget_root, openPending)

            val refreshIntent = Intent(context, AuroraWidgetProvider::class.java).apply {
                action = ACTION_REFRESH
            }
            val refreshPending = PendingIntent.getBroadcast(
                context,
                appWidgetId + 10_000,
                refreshIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
            views.setOnClickPendingIntent(R.id.widget_time, refreshPending)

            manager.updateAppWidget(appWidgetId, views)
        }

        private fun formatNum(v: Double?, lang: String): String {
            if (v == null || v.isNaN()) return "-"
            val s = String.format(Locale.US, "%.1f", v)
            return if (lang == "ru") s.replace('.', ',') else s
        }

        private fun formatTime(ms: Long): String {
            if (ms <= 0L) return ""
            return SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(ms))
        }
    }
}

class AuroraSmallWidgetProvider : AuroraWidgetProvider()
