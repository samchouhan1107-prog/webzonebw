package `in`.webzonebw.pccleaner.agent

import android.content.Context
import android.content.Intent
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.StatFs
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.time.Instant

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme {
                Surface(modifier = Modifier.fillMaxSize()) { DeviceDashboard(this) }
            }
        }
    }
}

@Composable
private fun DeviceDashboard(context: Context) {
    val refreshToken = remember { mutableStateOf(0) }
    val report = remember(refreshToken.value) { readDeviceReport(context) }
    val engine = remember(context) { StorageEngine(context) }
    val scope = rememberCoroutineScope()
    var cacheBytes by remember { mutableStateOf<Long?>(null) }
    var cacheMessage by remember { mutableStateOf("Not scanned") }
    var confirmCacheClear by remember { mutableStateOf(false) }
    var pickedItems by remember { mutableStateOf<List<StorageEngine.PickedItem>>(emptyList()) }
    var pickedStatus by remember { mutableStateOf("Choose files to inspect their names, sizes and exact duplicate hashes.") }
    var isAnalyzing by remember { mutableStateOf(false) }

    val filePicker = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments()) { uris ->
        if (uris.isNotEmpty()) {
            isAnalyzing = true
            pickedStatus = "Measuring selected files…"
            scope.launch {
                val items = withContext(Dispatchers.IO) { engine.analyzePickedFiles(uris) }
                pickedItems = items
                val unavailable = items.count { it.sizeBytes == null }
                val hashesUnavailable = items.count { it.sha256 == null }
                pickedStatus = "${items.size} user-selected files checked; $unavailable size and $hashesUnavailable hash measurements unavailable. Exact duplicates require measured matching SHA-256 hashes."
                isAnalyzing = false
            }
        }
    }

    val largeItems = pickedItems.filter { it.isLarge }
    val apkItems = pickedItems.filter { it.name.endsWith(".apk", ignoreCase = true) }
    val duplicateGroups = pickedItems.filter { it.sha256 != null }.groupBy { it.sha256 }.values.filter { it.size > 1 }
    val battery = (report.opt("batteryPercent") as? Number)?.toInt() ?: -1
    val storage = report.optJSONObject("storage")

    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Text("WebZoneBW Cleaner", style = MaterialTheme.typography.headlineMedium)
        Text("Mobile and tablet experience · Android")
        ReportCard("Device information", "${report.optString("manufacturer")} ${report.optString("model")}\n" +
            "Android ${report.optString("androidVersion")} (API ${report.optInt("apiLevel")})")
        ReportCard("Battery", if (battery >= 0) "$battery% · ${report.optString("powerSource")}" else
            "Battery level unavailable · ${report.optString("powerSource")}")
        if (storage != null && storage.has("totalBytes")) {
            ReportCard("Device storage", "${formatBytes(storage.opt("freeBytes") as? Number)} available of " +
                "${formatBytes(storage.opt("totalBytes") as? Number)}")
        } else {
            ReportCard("Device storage", "Shared storage capacity unavailable.")
        }
        ReportCard("Report measurement time", report.optString("measuredAt", "Unavailable"))

        ReportCard("App cache and residual junk", "Scans and clears temporary files owned by this app only. Other apps' private caches are inaccessible.")
        Button(onClick = {
            scope.launch {
                val scan = withContext(Dispatchers.IO) { engine.scanAppCache() }
                cacheBytes = (scan.opt("spaceRecoverableBytes") as? Number)?.toLong()
                val completeness = if (scan.optBoolean("measurementComplete", false)) "complete" else "partial; full size unavailable"
                cacheMessage = "${scan.optInt("filesFound")} files found · ${formatBytes(cacheBytes)} · $completeness"
            }
        }, modifier = Modifier.fillMaxWidth()) { Text("Scan this app's cache") }
        if (cacheBytes != null) {
            Text(cacheMessage, style = MaterialTheme.typography.bodySmall)
            Button(onClick = { confirmCacheClear = true }, enabled = cacheBytes!! > 0, modifier = Modifier.fillMaxWidth()) {
                Text("Clear this app's cache")
            }
        }

        ReportCard("Large files and duplicate candidates", "Choose files in Android's picker. The app reads only the files you select; it does not crawl other apps or private folders. Files at least 100 MiB are listed as large. Exact duplicates are verified with SHA-256.")
        Button(onClick = { filePicker.launch(arrayOf("*/*")) }, enabled = !isAnalyzing, modifier = Modifier.fillMaxWidth()) {
            Text(if (isAnalyzing) "Measuring selected files…" else "Choose files to analyze")
        }
        Text(pickedStatus, style = MaterialTheme.typography.bodySmall)
        if (pickedItems.isNotEmpty()) {
            Text("Selected: ${pickedItems.size} · APK installers: ${apkItems.size} · Large (≥100 MiB): ${largeItems.size} · Exact duplicate groups: ${duplicateGroups.size}")
            apkItems.take(25).forEach { item ->
                Text("APK installer · ${item.name} · ${formatBytes(item.sizeBytes?.let { it as Number })}", style = MaterialTheme.typography.bodySmall)
            }
            largeItems.take(25).forEach { item ->
                Text("Large · ${item.name} · ${formatBytes(item.sizeBytes?.let { it as Number })}", style = MaterialTheme.typography.bodySmall)
            }
            duplicateGroups.forEachIndexed { index, group ->
                Text("Exact duplicate group ${index + 1}: ${group.joinToString { it.name }} · ${formatBytes(group.first().sizeBytes?.let { it as Number })}", style = MaterialTheme.typography.bodySmall)
            }
        }

        ReportCard("Trash and Recycle Bin", "Trash is controlled by each storage app. Review Files → Trash or Photos → Trash on your device. This app does not claim it can empty every app's trash or recover space from another app's private data.")
        OutlinedButton(onClick = {
            val intent = Intent(Settings.ACTION_INTERNAL_STORAGE_SETTINGS)
            if (intent.resolveActivity(context.packageManager) != null) context.startActivity(intent)
        }, modifier = Modifier.fillMaxWidth()) { Text("Open Android storage settings") }

        ReportCard("Unused apps", "Android controls app usage and uninstall access. Review the system Apps screen; uninstall actions are completed by Android and require your confirmation.")
        OutlinedButton(onClick = { context.startActivity(Intent(Settings.ACTION_MANAGE_APPLICATIONS_SETTINGS)) }, modifier = Modifier.fillMaxWidth()) {
            Text("Review installed apps in Settings")
        }

        Button(onClick = { refreshToken.value++ }, modifier = Modifier.fillMaxWidth()) { Text("Refresh device report") }
        Button(onClick = { shareReport(context, report) }, modifier = Modifier.fillMaxWidth()) { Text("Export / share local report") }
        ReportCard("Platform limits", "No Windows repair actions are available here. Device-wide cache cleaning, silent app removal and unrestricted storage access are not supported.")
    }

    if (confirmCacheClear) {
        AlertDialog(
            onDismissRequest = { confirmCacheClear = false },
            title = { Text("Clear this app's cache?") },
            text = { Text("Remove the measured ${formatBytes(cacheBytes)} from this app's temporary cache. Other apps and your documents are not targeted. Disk-space reclaimed is not attributed from a global free-space reading.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmCacheClear = false
                    scope.launch {
                        val result = withContext(Dispatchers.IO) { engine.clearOwnCache(confirm = true) }
                        cacheBytes = (result.opt("cacheBytesRemaining") as? Number)?.toLong()
                        cacheMessage = "${result.optString("status")} · removed ${formatBytes(result.opt("cacheBytesRemoved") as? Number)} · disk reclaimed: unavailable"
                    }
                }) { Text("Clear app cache") }
            },
            dismissButton = { TextButton(onClick = { confirmCacheClear = false }) { Text("Cancel") } }
        )
    }
}

@Composable
private fun ReportCard(title: String, value: String) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(value, style = MaterialTheme.typography.bodyMedium)
        }
    }
}

private fun readDeviceReport(context: Context): JSONObject {
    val report = JSONObject().apply {
        put("manufacturer", Build.MANUFACTURER.ifBlank { "Unavailable" })
        put("model", Build.MODEL.ifBlank { "Unavailable" })
        put("androidVersion", Build.VERSION.RELEASE ?: "Unavailable")
        put("apiLevel", Build.VERSION.SDK_INT)
        put("measuredAt", Instant.now().toString())
    }
    try {
        val manager = context.getSystemService(Context.BATTERY_SERVICE) as BatteryManager
        val level = manager.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
        report.put("batteryPercent", if (level in 0..100) level else JSONObject.NULL)
        val intent = context.registerReceiver(null, android.content.IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val plugged = intent?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0
        report.put("powerSource", when (plugged) {
            1 -> "AC power"; 2 -> "USB power"; 4 -> "Wireless power"; else -> "Battery or unavailable"
        })
    } catch (_: Exception) {
        report.put("batteryPercent", JSONObject.NULL)
        report.put("powerSource", "Unavailable")
    }
    try {
        val stat = StatFs(android.os.Environment.getDataDirectory().absolutePath)
        report.put("storage", JSONObject().apply { put("totalBytes", stat.totalBytes); put("freeBytes", stat.availableBytes) })
    } catch (_: Exception) { report.put("storage", JSONObject.NULL) }
    return report
}

private fun formatBytes(number: Number?): String {
    val bytes = number?.toLong() ?: return "Unavailable"
    if (bytes < 0) return "Unavailable"
    val units = listOf("B", "KB", "MB", "GB", "TB")
    var value = bytes.toDouble(); var unit = 0
    while (value >= 1024.0 && unit < units.lastIndex) { value /= 1024.0; unit++ }
    return if (unit == 0) "$bytes B" else "%.2f %s".format(value, units[unit])
}

private fun shareReport(context: Context, report: JSONObject) {
    val intent = Intent(Intent.ACTION_SEND).apply {
        type = "application/json"
        putExtra(Intent.EXTRA_SUBJECT, "WebZoneBW Android device report")
        putExtra(Intent.EXTRA_TEXT, report.toString(2))
    }
    context.startActivity(Intent.createChooser(intent, "Share device report"))
}
