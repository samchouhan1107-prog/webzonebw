package `in`.webzonebw.pccleaner.agent

// Part 1

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Executes commands received from the WebZoneBW server.
 * Each handler validates its own inputs and enforces the Phase 6
 * safety rules (confirmation, allowlist, retention).
 */
class CommandDispatcher(
    private val context: Context,
    private val storage: StorageEngine,
    private val api: DeviceApi
) {

    suspend fun handle(command: DeviceApi.CommandEnvelope) {
        val result: JSONObject = try {
            when (command.type) {
                "ping" -> JSONObject().put("ok", true)
                "storage-analysis" -> storage.storageAnalysis()
                "scan" -> handleScan(command.payload)
                "cleanup" -> handleCleanup(command.payload)
                "duplicates" -> handleDuplicates(command.payload)
                else -> JSONObject().apply {
                    put("error", "unknown-command-type")
                    put("type", command.type)
                }
            }
        } catch (e: Exception) {
            JSONObject().apply {
                put("error", e.message ?: "unknown")
            }
        }
        try {
            api.submitResult(command.commandId, !result.has("fatal"), result)
        } catch (e: Exception) {
            // Network failure while reporting: retry on next poll cycle.
        }
    }

    private fun handleScan(payload: JSONObject): JSONObject {
        // Scan is always read-only and therefore safe without confirmation.
        val appCache = storage.scanAppCache()
        val media = storage.scanMediaStore()
        return JSONObject().apply {
            put("scanType", payload.optString("scanType", "quick"))
            put("categories", JSONObject().apply {
                put("appCache", appCache)
                put("mediaStore", media)
            })
            put("filesFound", appCache.optInt("filesFound", 0))
            put(
                "spaceRecoverableBytes",
                appCache.optLong("spaceRecoverableBytes", 0L)
            )
            put("status", "completed")
        }
    }

    private fun handleCleanup(payload: JSONObject): JSONObject {
        // DESTRUCTIVE — requires explicit confirm flag from the web UI,
        // which itself required an on-screen confirmation from the user.
        val confirm = payload.optBoolean("confirm", false)
        if (!confirm) {
            return JSONObject().apply {
                put("status", "rejected")
                put("reason", "confirmation-required")
            }
        }
        val operationType = payload.optString("operationType", "app-cache")
        return when (operationType) {
            "app-cache" -> {
                val paths = payload.optJSONArray("targetPaths") ?: JSONArray()
                val list = (0 until paths.length()).mapNotNull { paths.optString(it, null) }
                storage.cleanupAppCache(list, confirm = true)
            }
            else -> JSONObject().apply {
                put("status", "rejected")
                put("reason", "unsupported-operation")
                put("operationType", operationType)
            }
        }
    }

    private fun handleDuplicates(payload: JSONObject): JSONObject {
        // Duplicate detection operates on URIs the user picked in the app
        // UI (SAF). Web commands cannot grant file access.
        val uris = SafAccess.rememberedUris(context)
        if (uris.isEmpty()) {
            return JSONObject().apply {
                put("status", "needs-user-input")
                put("reason", "no-saf-locations-selected")
            }
        }
        return storage.findDuplicates(uris)
    }
}
