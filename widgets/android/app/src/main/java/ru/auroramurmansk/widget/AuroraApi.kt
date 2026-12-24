package ru.auroramurmansk.widget

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import kotlin.math.PI
import kotlin.math.asin
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin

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

data class PointMeta(
    val id: String,
    val lat: Double,
    val lon: Double,
    val thr: Double,
    val names: Map<String, String>
)

object AuroraApi {
    private const val WIDGET_VER = "v90"
    private const val API_BASE = "https://aurora-push.aurora-murmansk.workers.dev/widget"
    private const val BUG_URL = "https://aurora-push.aurora-murmansk.workers.dev/widget-bug"
    private const val PREFS_NAME = "aurora_widget_prefs"

    private val SNOW_CODES = setOf(71, 73, 75, 77, 85, 86)
    private val RAIN_CODES = setOf(51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82, 95, 96, 99)

    val POINTS_META = listOf(
        PointMeta("murmansk", 68.9678, 33.0992, 3.0, mapOf("ru" to "Мурманск", "en" to "Murmansk", "zh" to "摩尔曼斯克")),
        PointMeta("teriberka", 69.1609, 35.1453, 3.0, mapOf("ru" to "Териберка", "en" to "Teriberka", "zh" to "捷里别尔卡")),
        PointMeta("monchegorsk", 67.9397, 32.8739, 3.5, mapOf("ru" to "Мончегорск", "en" to "Monchegorsk", "zh" to "蒙切哥尔斯克")),
        PointMeta("lovozero", 68.0056, 35.0187, 3.6, mapOf("ru" to "Ловозеро", "en" to "Lovozero", "zh" to "洛沃泽罗")),
        PointMeta("kirovsk", 67.6148, 33.6727, 3.7, mapOf("ru" to "Кировск", "en" to "Kirovsk", "zh" to "基洛夫斯克")),
        PointMeta("apatity", 67.5827, 33.4134, 3.7, mapOf("ru" to "Апатиты", "en" to "Apatity", "zh" to "阿帕季特")),
        PointMeta("kandalaksha", 67.1512, 32.4128, 3.8, mapOf("ru" to "Кандалакша", "en" to "Kandalaksha", "zh" to "坎达拉克沙"))
    )

    val POINTS = POINTS_META.map { it.id to it.names }

    val LANGS = listOf(
        "ru" to "Русский",
        "en" to "English",
        "zh" to "中文"
    )

    fun pointLabel(pointId: String, lang: String): String {
        val entry = POINTS_META.firstOrNull { it.id == pointId }
        return entry?.names?.get(lang) ?: entry?.names?.get("ru") ?: pointId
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

    private fun httpGet(url: String, timeoutMs: Int): String? {
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            connectTimeout = timeoutMs
            readTimeout = timeoutMs
            requestMethod = "GET"
            useCaches = false
            setRequestProperty("Cache-Control", "no-cache")
        }
        return try {
            if (conn.responseCode in 200..299) {
                conn.inputStream.bufferedReader().use { it.readText() }
            } else null
        } finally {
            conn.disconnect()
        }
    }

    fun fetch(context: Context, pointId: String, lang: String): FetchResult {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val cacheKey = "cache_v2_${pointId}_$lang"
        val encodedPoint = URLEncoder.encode(pointId, "UTF-8")
        val encodedLang = URLEncoder.encode(lang, "UTF-8")
        val target = "$API_BASE?point=$encodedPoint&lang=$encodedLang"

        var workerErr: String? = null
        if (hasNetwork(context)) {
            try {
                val text = httpGet(target, 5_500)
                val parsed = if (text != null) parse(text) else null
                if (parsed != null) {
                    prefs.edit().putString(cacheKey, text).apply()
                    return FetchResult(parsed, offline = false, error = null)
                }
                workerErr = if (text == null) "worker_http_fail" else "invalid_widget_json"
            } catch (e: Exception) {
                workerErr = e.message ?: e.javaClass.simpleName
            }

            // Прямой запасной путь Open-Meteo + NOAA, если workers.dev заблокирован провайдером в РФ.
            try {
                val direct = fetchDirectFallback(pointId, lang)
                if (direct != null) {
                    return FetchResult(direct, offline = false, error = null)
                }
            } catch (_: Exception) {
                // падаем в локальный кэш
            }
        }

        val cached = prefs.getString(cacheKey, null)
        val parsedCache = if (cached != null) parse(cached) else null
        return FetchResult(parsedCache, offline = true, error = workerErr)
    }

    private fun solarAltitude(nowMs: Long, lat: Double, lon: Double): Double {
        val rad = PI / 180.0
        val d = (nowMs - 946728000000L) / 86400000.0
        val g = (357.529 + 0.98560028 * d) * rad
        val q = 280.459 + 0.98564736 * d
        val l = (q + 1.915 * sin(g) + 0.020 * sin(2 * g)) * rad
        val eps = (23.439 - 0.00000036 * d) * rad
        val dec = asin(sin(eps) * sin(l))
        val ra = atan2(cos(eps) * sin(l), cos(l)) / rad
        val gmst = (18.697374558 + 24.06570982441908 * d) % 24.0
        val ha = (((gmst * 15.0 + lon - ra) % 360.0) + 540.0) % 360.0 - 180.0
        val sinAlt = sin(lat * rad) * sin(dec) + cos(lat * rad) * cos(dec) * cos(ha * rad)
        return asin(max(-1.0, min(1.0, sinAlt))) / rad
    }

    private fun fetchDirectFallback(pointId: String, lang: String): WidgetSnapshot? {
        val meta = POINTS_META.firstOrNull { it.id == pointId } ?: POINTS_META.first()
        val nowMs = System.currentTimeMillis()
        val omUrl = "https://api.open-meteo.com/v1/forecast" +
            "?latitude=${meta.lat}&longitude=${meta.lon}" +
            "&current=cloud_cover,cloud_cover_low,cloud_cover_mid,cloud_cover_high,temperature_2m,weather_code,snowfall,rain" +
            "&models=icon_eu&timezone=UTC"

        val omRaw = try { httpGet(omUrl, 7_000) } catch (_: Exception) { null }
        val kpRaw = try { httpGet("https://services.swpc.noaa.gov/json/planetary_k_index_1m.json", 7_000) } catch (_: Exception) { null }
        val bzRaw = try { httpGet("https://services.swpc.noaa.gov/products/summary/solar-wind-mag-field.json", 6_000) } catch (_: Exception) { null }

        if (omRaw == null && kpRaw == null) return null

        val cur = omRaw?.let { JSONObject(it).optJSONObject("current") }
        val l = cur?.optFiniteDouble("cloud_cover_low")
        val m = cur?.optFiniteDouble("cloud_cover_mid")
        val h = cur?.optFiniteDouble("cloud_cover_high")
        val cloud = if (l != null || m != null || h != null) {
            val t = (1.0 - (l ?: 0.0) / 100.0) * (1.0 - (m ?: 0.0) * 0.8 / 100.0) * (1.0 - (h ?: 0.0) * 0.35 / 100.0)
            ((1.0 - t) * 100.0).roundToInt()
        } else {
            cur?.optFiniteDouble("cloud_cover")?.roundToInt()
        }
        val temp = cur?.optFiniteDouble("temperature_2m")?.roundToInt()
        val code = cur?.optFiniteDouble("weather_code")?.roundToInt()
        val snow = cur?.optFiniteDouble("snowfall")
        val rain = cur?.optFiniteDouble("rain")
        val (pType, pInt) = when {
            (snow != null && snow >= 0.05) || (code != null && code in SNOW_CODES) -> {
                val i = when { (snow != null && snow >= 1.5) || code == 75 || code == 86 -> 3; (snow != null && snow >= 0.4) || code == 73 -> 2; else -> 1 }
                "snow" to i
            }
            (rain != null && rain >= 0.05) || (code != null && code in RAIN_CODES) -> {
                val i = when { (rain != null && rain >= 4.0) || code in setOf(65, 82, 95, 96, 99) -> 3; (rain != null && rain >= 1.0) || code in setOf(55, 63, 67, 81) -> 2; else -> 1 }
                "rain" to i
            }
            code == 45 || code == 48 -> "fog" to (if (code == 48) 2 else 1)
            else -> "none" to 0
        }

        var kp: Double? = null
        if (kpRaw != null) {
            val arr = JSONArray(kpRaw)
            for (i in arr.length() - 1 downTo 0) {
                val item = arr.optJSONObject(i) ?: continue
                val v = item.optFiniteDouble("estimated_kp") ?: item.optFiniteDouble("kp_index")
                if (v != null) { kp = (v * 10.0).roundToInt() / 10.0; break }
            }
        }
        var bz: Double? = null
        if (bzRaw != null) {
            val row = if (bzRaw.trim().startsWith("[")) JSONArray(bzRaw).optJSONObject(0) else JSONObject(bzRaw)
            row?.optFiniteDouble("bz_gsm")?.let { bz = (it * 10.0).roundToInt() / 10.0 }
        }

        val alt = solarAltitude(nowMs, meta.lat, meta.lon)
        val dark = if (alt <= -12.0) "full" else if (alt <= -6.0) "twilight" else "light"
        val thr = meta.thr
        val level = if (dark == "light") "low" else {
            val actHigh = (kp != null && kp >= thr) || (bz != null && bz <= -10.0)
            val actMid = (kp != null && kp >= thr - 1.0) || (bz != null && bz <= -5.0)
            val skyClear = cloud == null || cloud <= 35
            val skyPart = cloud == null || cloud <= 65
            when {
                actHigh && skyClear && dark == "full" -> "high"
                (actHigh && skyPart) || (actMid && skyClear) -> "mid"
                else -> "low"
            }
        }
        val aurora = if (dark == "light") 0 else when {
            kp != null && kp >= 6.5 -> 4
            (kp != null && kp >= 5.0) || (level == "high" && bz != null && bz <= -8.0) -> 3
            level == "high" || (kp != null && kp >= thr) -> 2
            level == "mid" || (kp != null && kp >= thr - 0.8) || (bz != null && bz <= -5.0) -> 1
            else -> 0
        }

        val status = when (lang) {
            "en" -> mapOf("high" to "High chance", "mid" to "Moderate chance", "low" to "Low chance")[level]!!
            "zh" -> mapOf("high" to "机会较高", "mid" to "机会中等", "low" to "机会较低")[level]!!
            else -> mapOf("high" to "Высокий шанс", "mid" to "Средний шанс", "low" to "Низкий шанс")[level]!!
        }
        val hint = when {
            dark == "light" -> if (lang == "en") "Too bright" else if (lang == "zh") "天色较亮" else "Сейчас светло"
            level == "high" -> if (lang == "en") "Look north" else if (lang == "zh") "请朝北看" else "Смотрите на север"
            cloud != null && cloud > 65 -> if (lang == "en") "Heavy cloud cover" else if (lang == "zh") "云层较厚" else "Плотная облачность"
            else -> if (lang == "en") "Quiet field" else if (lang == "zh") "地磁较平静" else "Спокойное поле"
        }
        val wLabel = when {
            pType == "snow" -> if (lang == "en") "Snow" else if (lang == "zh") "降雪" else "Снег"
            pType == "rain" -> if (lang == "en") "Rain" else if (lang == "zh") "降雨" else "Дождь"
            pType == "fog" -> if (lang == "en") "Fog" else if (lang == "zh") "有雾" else "Туман"
            cloud != null && cloud >= 80 -> if (lang == "en") "Overcast" else if (lang == "zh") "阴天" else "Пасмурно"
            cloud != null && cloud >= 30 -> if (lang == "en") "Cloudy" else if (lang == "zh") "多云" else "Облачно"
            else -> if (lang == "en") "Clear" else if (lang == "zh") "晴朗" else "Ясно"
        }
        val synodic = 29.53058867
        val days = (nowMs - 947182440000L) / 86400000.0
        val phase = (((days % synodic) + synodic) % synodic) / synodic
        val illum = (((1.0 - cos(phase * PI * 2.0)) / 2.0) * 100.0).roundToInt()

        return WidgetSnapshot(
            pointId = meta.id,
            pointName = meta.names[lang] ?: meta.names["ru"]!!,
            level = level,
            status = status,
            hint = hint,
            weatherLabel = wLabel,
            kp = kp,
            kpThreshold = thr,
            bz = bz,
            cloud = cloud,
            temp = temp,
            precipType = pType,
            precipIntensity = pInt,
            aurora = aurora,
            moonUp = dark != "light" && illum >= 12,
            moonIllum = illum,
            moonWaxing = phase < 0.5,
            dark = dark,
            reports = 0,
            stale = false,
            updatedAt = nowMs,
            url = "https://auroramurmansk.ru/#point=${meta.id}"
        )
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
