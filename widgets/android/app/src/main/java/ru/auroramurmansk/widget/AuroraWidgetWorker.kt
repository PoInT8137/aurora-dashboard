package ru.auroramurmansk.widget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

class AuroraWidgetWorker(
    appContext: Context,
    params: WorkerParameters
) : Worker(appContext, params) {

    override fun doWork(): Result {
        val manager = AppWidgetManager.getInstance(applicationContext)
        // Дедупликация сетевых запросов внутри одного прохода WorkManager.
        val cache = HashMap<Pair<String, String>, FetchResult>()
        val pendingBugs = ArrayList<Pair<String, String>>()

        fun fetchCached(pointId: String, lang: String): FetchResult {
            val key = pointId to lang
            return cache.getOrPut(key) {
                val res = AuroraApi.fetch(applicationContext, pointId, lang)
                if (res.error != null) pendingBugs.add(pointId to "fetch_failed: ${res.error}")
                res
            }
        }

        val mediumIds = manager.getAppWidgetIds(
            ComponentName(applicationContext, AuroraWidgetProvider::class.java)
        )
        for (id in mediumIds) {
            val pointId = AuroraApi.getPoint(applicationContext, id)
            val lang = AuroraApi.getLang(applicationContext, id)
            AuroraWidgetProvider.updateWidget(applicationContext, manager, id, isSmall = false, prefetched = fetchCached(pointId, lang))
        }

        val smallIds = manager.getAppWidgetIds(
            ComponentName(applicationContext, AuroraSmallWidgetProvider::class.java)
        )
        for (id in smallIds) {
            val pointId = AuroraApi.getPoint(applicationContext, id)
            val lang = AuroraApi.getLang(applicationContext, id)
            AuroraWidgetProvider.updateWidget(applicationContext, manager, id, isSmall = true, prefetched = fetchCached(pointId, lang))
        }

        // Отправляем баг-репорт ПОСЛЕ того, как виджеты уже обновились (не тормозит UI).
        if (pendingBugs.isNotEmpty()) {
            val first = pendingBugs.first()
            AuroraApi.reportBug(applicationContext, first.first, first.second)
        }
        return Result.success()
    }

    companion object {
        private const val PERIODIC_NAME = "aurora_widget_periodic"
        private const val ONCE_NAME = "aurora_widget_once"

        fun schedulePeriodic(context: Context) {
            val constraints = Constraints.Builder()
                .setRequiredNetworkType(NetworkType.CONNECTED)
                .build()
            val req = PeriodicWorkRequestBuilder<AuroraWidgetWorker>(15, TimeUnit.MINUTES)
                .setConstraints(constraints)
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                PERIODIC_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                req
            )
        }

        fun cancelPeriodic(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(PERIODIC_NAME)
        }

        fun runNow(context: Context) {
            val req = OneTimeWorkRequestBuilder<AuroraWidgetWorker>()
                .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                ONCE_NAME,
                ExistingWorkPolicy.REPLACE,
                req
            )
        }
    }
}
