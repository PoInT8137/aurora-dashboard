package ru.auroramurmansk.widget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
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

        val mediumIds = manager.getAppWidgetIds(
            ComponentName(applicationContext, AuroraWidgetProvider::class.java)
        )
        for (id in mediumIds) {
            AuroraWidgetProvider.updateWidget(applicationContext, manager, id, isSmall = false)
        }

        val smallIds = manager.getAppWidgetIds(
            ComponentName(applicationContext, AuroraSmallWidgetProvider::class.java)
        )
        for (id in smallIds) {
            AuroraWidgetProvider.updateWidget(applicationContext, manager, id, isSmall = true)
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

        fun runNow(context: Context) {
            val req = OneTimeWorkRequestBuilder<AuroraWidgetWorker>().build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                ONCE_NAME,
                ExistingWorkPolicy.REPLACE,
                req
            )
        }
    }
}
