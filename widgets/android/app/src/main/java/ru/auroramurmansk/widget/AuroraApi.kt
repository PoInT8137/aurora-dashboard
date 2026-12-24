package ru.auroramurmansk.widget

import android.content.Context
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

data class WidgetSnapshot(
    val pointId: String,
    val pointName: String,
    val level: String,
    val status: String,
    val hint: String,
    val kp: Double?,
    val kpThreshold: Double?,
    val bz: Double?,
    val cloud: Int?,
    val temp: Int?,
    val precipType: String,
    val precipIntensity: Int,
    val aurora: Int,
    val dark: String,
    val reports: Int,
    val stale: Boolean,
    val updatedAt: Long,
    val url: String
)

object AuroraApi {
    private const val API_BASE = "https://aurora-push.aurora-murmansk.workers.dev/widget"
    private const val PREFS_NAME = "aurora_widget_prefs"

    val POINTS = listOf(
        "murmansk" to "Мурманск",
        "teriberka" to "Териберка",
        "monchegorsk" to "Мончегорск",
        "lovozero" to "Ловозеро",
        "kirovsk" to "Кировск",
        "apatity" to "Апатиты",
        "kandalaksha" to "Кандалакша"
    )

    val LANGS = listOf(
        "ru" to "Русский",
        "en" to "English",
        "zh" to "中文"
    )

    fun savePoint(context: Context, appWidgetId: Int, pointId: String, lang: String) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
            .putString("point_$appWidgetId", pointId)
            .putString("lang_$appWidgetId", lang)
            .putString("default_point", pointId)
            .putString("default_lang", lang)
            .apply()
    }

    fun getPoint(context: Context, appWidgetId: Int): String {
        val p = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return p.getString("point_$appWidgetId", null)
            ?: p.getString("default_point", "murmansk")
            ?: "murmansk"
    }

    fun getLang(context: Context, appWidgetId: Int): String {
        val p = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return p.getString("lang_$appWidgetId", null)
            ?: p.getString("default_lang", "ru")
            ?: "ru"
    }

    fun fetch(context: Context, pointId: String, lang: String): Pair<WidgetSnapshot?, Boolean> {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val cacheKey = "cache_${pointId}_$lang"
        try {
            val encodedPoint = URLEncoder.encode(pointId, "UTF-8")
            val encodedLang = URLEncoder.encode(lang, "UTF-8")
            val conn = (URL("$API_BASE?point=$encodedPoint&lang=$encodedLang").openConnection() as HttpURLConnection).apply {
                connectTimeout = 10_000
                readTimeout = 10_000
                requestMethod = "GET"
            }
            try {
                if (conn.responseCode in 200..299) {
                    val text = conn.inputStream.bufferedReader().use { it.readText() }
                    val parsed = parse(text)
                    if (parsed != null) {
                        prefs.edit().putString(cacheKey, text).apply()
                        return parsed to false
                    }
                }
            } finally {
                conn.disconnect()
            }
        } catch (_: Exception) {
            // сеть недоступна, читаем сохранённый кэш
        }

        val cached = prefs.getString(cacheKey, null)
        return if (cached != null) parse(cached) to true else null to true
    }

    private fun parse(raw: String): WidgetSnapshot? {
        return try {
            val json = JSONObject(raw)
            if (json.optInt("v", 0) != 1) return null
            val pt = json.optJSONObject("point") ?: return null
            val precip = json.optJSONObject("precip")
            WidgetSnapshot(
                pointId = pt.optString("id", "murmansk"),
                pointName = pt.optString("name", "Мурманск"),
                level = json.optString("level", "low"),
                status = json.optString("status", ""),
                hint = json.optString("hint", ""),
                kp = if (json.isNull("kp")) null else json.optDouble("kp"),
                kpThreshold = if (json.isNull("kpThreshold")) null else json.optDouble("kpThreshold"),
                bz = if (json.isNull("bz")) null else json.optDouble("bz"),
                cloud = if (json.isNull("cloud")) null else json.optInt("cloud"),
                temp = if (json.isNull("temp")) null else json.optInt("temp"),
                precipType = precip?.optString("type", "none") ?: "none",
                precipIntensity = precip?.optInt("intensity", 0) ?: 0,
                aurora = json.optInt("aurora", 0),
                dark = json.optString("dark", "light"),
                reports = json.optInt("reports", 0),
                stale = json.optBoolean("stale", false),
                updatedAt = json.optLong("updatedAt", 0L),
                url = json.optString("url", "https://auroramurmansk.ru")
            )
        } catch (_: Exception) {
            null
        }
    }
}
