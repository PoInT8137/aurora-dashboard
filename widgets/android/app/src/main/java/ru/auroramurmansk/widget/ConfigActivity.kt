package ru.auroramurmansk.widget

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.os.Bundle
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.Spinner
import android.widget.Toast

class ConfigActivity : Activity() {

    private var appWidgetId = AppWidgetManager.INVALID_APPWIDGET_ID

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_config)

        appWidgetId = intent?.extras?.getInt(
            AppWidgetManager.EXTRA_APPWIDGET_ID,
            AppWidgetManager.INVALID_APPWIDGET_ID
        ) ?: AppWidgetManager.INVALID_APPWIDGET_ID

        if (appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
            setResult(RESULT_CANCELED)
        }

        val pointSpinner = findViewById<Spinner>(R.id.spinner_point)
        val langSpinner = findViewById<Spinner>(R.id.spinner_lang)
        val saveBtn = findViewById<Button>(R.id.btn_save)

        pointSpinner.adapter = ArrayAdapter(
            this,
            android.R.layout.simple_spinner_dropdown_item,
            AuroraApi.POINTS.map { it.second }
        )
        langSpinner.adapter = ArrayAdapter(
            this,
            android.R.layout.simple_spinner_dropdown_item,
            AuroraApi.LANGS.map { it.second }
        )

        val currentPoint = AuroraApi.getPoint(this, appWidgetId)
        val currentLang = AuroraApi.getLang(this, appWidgetId)
        val pIdx = AuroraApi.POINTS.indexOfFirst { it.first == currentPoint }.coerceAtLeast(0)
        val lIdx = AuroraApi.LANGS.indexOfFirst { it.first == currentLang }.coerceAtLeast(0)
        pointSpinner.setSelection(pIdx)
        langSpinner.setSelection(lIdx)

        saveBtn.setOnClickListener {
            val pointId = AuroraApi.POINTS[pointSpinner.selectedItemPosition].first
            val lang = AuroraApi.LANGS[langSpinner.selectedItemPosition].first
            AuroraApi.savePoint(this, appWidgetId, pointId, lang)
            AuroraWidgetWorker.schedulePeriodic(this)
            AuroraWidgetWorker.runNow(this)

            if (appWidgetId != AppWidgetManager.INVALID_APPWIDGET_ID) {
                val result = Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId)
                setResult(RESULT_OK, result)
                finish()
            } else {
                Toast.makeText(this, R.string.saved_hint, Toast.LENGTH_LONG).show()
            }
        }
    }
}
