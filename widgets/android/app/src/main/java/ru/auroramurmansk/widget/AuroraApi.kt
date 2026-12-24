package ru.auroramurmansk.widget

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import kotlin.math.roundToInt

data class WidgetSnapshot(
    val pointId: String,
    val pointName: String,
    val level: String,
    val status: String,
    val hint: String,
    val weatherLabel: String,
    val kp: Double?,
    val kpThreshold: Double?,
    val bz: Double?,
    val cloud: Int?,
    val temp: Int?,
    val precipType: String,
    val precipIntensity: Int,
    val aurora: Int,
    val moonUp: Boolean,
    val moonIllum: Int,
    val moonWaxing: Boolean,
    val dark: String,
    val reports: Int,
    val stale: Boolean,
    val updatedAt: Long,
    val url: String
)

data class FetchResult(
    val snap: WidgetSnapshot?,
    val offline: Boolean,
    val error: String?
)

object AuroraApi {
    private const val WIDGET_VER = "v89"
    private const val API_BASE = "https://aurora-push.aurora-murmansk.workers.dev/widget"
    private const val BUG_URL = "https://aurora-push.aurora-murmansk.workers.dev/widget-bug"
    private const val PREFS_NAME = "aurora_widget_prefs"

    val POINTS = listOf(
        "murmansk" to mapOf("ru" to "Мурманск", "en" to "Murmansk", "zh" to "摩尔曼斯克"),
        "teriberka" to mapOf("ru" to "Териберка", "en" to "Teriberka", "zh" to "捷里别尔卡"),
        "monchegorsk" to mapOf("ru" to "Мончегорск", "en" to "Monchegorsk", "zh" to "蒙切哥尔斯克"),
        "lovozero" to mapOf("ru" to "Ловозеро", "en" to "Lovozero", "zh" to "洛沃泽罗"),
        "kirovsk" to mapOf("ru" to "Кировск", "en" to "Kirovsk", "zh" to "基洛夫斯克"),
        "apatity" to mapOf("ru" to "Апатиты", "en" to "Apatity", "zh" to "阿帕季特"),
        "kandalaksha" to mapOf("ru" to "Кандалакша", "en" to "Kandalaksha", "zh" to "坎达拉克沙")
    )

    val LANGS = listOf(
        "ru" to "Русский",
        "en" to "English",
        "zh" to "中文"
    )

    fun pointLabel(pointId: String, lang: String): String {
        val entry = POINTS.firstOrNull { it.first == pointId }
        return entry?.second?.get(lang) ?: entry?.second?.get("ru") ?: pointId
    }

    fun savePoint(context: Context, appWidgetId: Int, pointId: String, lang: String) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
            .putString("point_$appWidgetId", pointId)
            .putString("lang_$appWidgetId", lang)
            .putString("default_point", pointId)
            .putString("default_lang", lang)
            .apply()
    }

    fun saveForAll(context: Context, widgetIds: IntArray, pointId: String, lang: String) {
        val ed = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
            .putString("default_point", pointId)
            .putString("default_lang", lang)
        for (id in widgetIds) {
            ed.putString("point_$id", pointId).putString("lang_$id", lang)
        }
        ed.apply()
    }

    fun removeWidget(context: Context, appWidgetId: Int) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
            .remove("point_$appWidgetId")
            .remove("lang_$appWidgetId")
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

    fun hasNetwork(context: Context): Boolean {
        return try {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            val net = cm?.activeNetwork ?: return false
            val caps = cm.getNetworkCapabilities(net) ?: return false
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        } catch (_: Exception) {
            true
        }
    }

    fun reportBug(context: Context, pointId: String, msg: String, detail: String = "") {
        if (!hasNetwork(context)) return
        try {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            val now = System.currentTimeMillis()
            val last = prefs.getLong("last_bug_ms", 0L)
            if (now - last < 60L * 60L * 1000L) return

            val payload = JSONObject().apply {
                put("platform", "android")
                put("v", WIDGET_VER)
                put("point", pointId)
                put("os", "Android ${Build.VERSION.RELEASE}")
                put("msg", msg.take(250))
                if (detail.isNotEmpty()) put("detail", detail.take(800))
            }.toString()

            val conn = (URL(BUG_URL).openConnection() as HttpURLConnection).apply {
                connectTimeout = 4_000
                readTimeout = 4_000
                requestMethod = "POST"
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
            }
            try {
                conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
                if (conn.responseCode in 200..299) {
                    prefs.edit().putLong("last_bug_ms", now).apply()
                }
            } finally {
                conn.disconnect()
            }
        } catch (_: Exception) {
            // сбой отправки репорта не должен ломать виджет
        }
    }

    fun fetch(context: Context, pointId: String, lang: String): FetchResult {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val cacheKey = "cache_v2_${pointId}_$lang"
        val encodedPoint = URLEncoder.encode(pointId, "UTF-8")
        val encodedLang = URLEncoder.encode(lang, "UTF-8")
        val target = "$API_BASE?point=$encodedPoint&lang=$encodedLang"

        var lastError: String? = null
        if (hasNetwork(context)) {
            for (attempt in 0 until 2) {
                try {
                    val conn = (URL(target).openConnection() as HttpURLConnection).apply {
                        connectTimeout = 5_000
                        readTimeout = 5_000
                        requestMethod = "GET"
                        useCaches = false
                        setRequestProperty("Cache-Control", "no-cache")
                    }
                    try {
                        val code = conn.responseCode
                        if (code in 200..299) {
                            val text = conn.inputStream.bufferedReader().use { it.readText() }
                            val parsed = parse(text)
                            if (parsed != null) {
                                prefs.edit().putString(cacheKey, text).apply()
                                return FetchResult(parsed, offline = false, error = null)
                            }
                            lastError = "invalid_widget_json"
                        } else {
                            lastError = "http_$code"
                        }
                    } finally {
                        conn.disconnect()
                    }
                } catch (e: Exception) {
                    lastError = e.message ?: e.javaClass.simpleName
                }
                if (attempt == 0) {
                    try { Thread.sleep(400) } catch (_: InterruptedException) { break }
                }
            }
        }

        val cached = prefs.getString(cacheKey, null)
        val parsedCache = if (cached != null) parse(cached) else null
        return FetchResult(parsedCache, offline = true, error = lastError)
    }

    private fun JSONObject.optStr(key: String, fallback: String): String {
        if (isNull(key)) return fallback
        val v = optString(key, fallback)
        return if (v.isEmpty()) fallback else v
    }

    private fun JSONObject.optFiniteDouble(key: String): Double? {
        if (isNull(key)) return null
        val v = optDouble(key, Double.NaN)
        return if (v.isNaN() || v.isInfinite()) null else v
    }

    private fun parse(raw: String): WidgetSnapshot? {
        return try {
            val json = JSONObject(raw)
            if (json.optInt("v", 0) != 1) return null
            val pt = json.optJSONObject("point") ?: return null
            val precip = json.optJSONObject("precip")
            val moon = json.optJSONObject("moon")
            val rawUrl = json.optStr("url", "https://auroramurmansk.ru")
            val safeUrl = if (rawUrl.startsWith("https://")) rawUrl else "https://auroramurmansk.ru"
            WidgetSnapshot(
                pointId = pt.optStr("id", "murmansk"),
                pointName = pt.optStr("name", "Мурманск"),
                level = json.optStr("level", "low"),
                status = json.optStr("status", ""),
                hint = json.optStr("hint", ""),
                weatherLabel = json.optStr("weatherLabel", ""),
                kp = json.optFiniteDouble("kp"),
                kpThreshold = json.optFiniteDouble("kpThreshold"),
                bz = json.optFiniteDouble("bz"),
                cloud = json.optFiniteDouble("cloud")?.roundToInt(),
                temp = json.optFiniteDouble("temp")?.roundToInt(),
                precipType = precip?.optStr("type", "none") ?: "none",
                precipIntensity = precip?.optInt("intensity", 0) ?: 0,
                aurora = json.optInt("aurora", 0),
                moonUp = moon?.optBoolean("up", false) ?: false,
                moonIllum = moon?.optInt("illum", 0) ?: 0,
                moonWaxing = moon?.optBoolean("waxing", true) ?: true,
                dark = json.optStr("dark", "light"),
                reports = json.optInt("reports", 0),
                stale = json.optBoolean("stale", false),
                updatedAt = json.optLong("updatedAt", 0L),
                url = safeUrl
            )
        } catch (_: Exception) {
            null
        }
    }
}
