package in.webzonebw.pccleaner.agent

// Part 1 — public API surface

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/**
 * Storage analysis and selective cleanup engine for the Android agent.
 *
 * DESIGN PRINCIPLES (Phase 6 safety):
 * - Only accesses storage the OS explicitly grants: the app's own
 *   sandbox, SAF-picked document trees, and read-only MediaStore queries.
 * - Never touches system directories. Never bypasses permissions.
 * - Every destructive action is preceded by a scan/preview and requires
 *   a `confirm: true` flag that originates from an explicit user
 *   confirmation on the web UI or in this app's UI.
 */
class StorageEngine(private val context: Context) {

    companion object {
        // System/personal dirs that must NEVER appear as cleanup targets.
        private val FORBIDDEN_PREFIXES = listOf(
            "/system", "/vendor", "/product", "/apex", "/data/system",
            "/data/misc", "/data/dalvik", "/data/app", "/data/property"
        )

        fun isPathForbidden(path: String): Boolean {
            val lower = path.lowercase()
            return FORBIDDEN_PREFIXES.any { lower.startsWith(it) }
        }
    }

    /**
     * Overall storage usage report for this device.
     * Uses only public APIs (StatFs on app-visible roots) — no hidden APIs.
     */
    fun storageAnalysis(): JSONObject {
        val result = JSONObject()
        val volumes = JSONArray()

        // App sandbox usage (always available, no permission needed).
        val cacheDir = context.cacheDir
        val filesDir = context.filesDir
        val externalAppDir = context.getExternalFilesDir(null)

        val appUsage = JSONObject().apply {
            put("cacheBytes", dirSize(cacheDir))
            put("filesBytes", dirSize(filesDir))
            put("externalFilesBytes", if (externalAppDir != null) dirSize(externalAppDir) else 0L)
        }
        result.put("appSandbox", appUsage)

        // Public storage volumes via Environment (read-only stats).
        val envStat = android.os.Environment.getExternalStorageState()
        val isMounted = envStat == android.os.Environment.MEDIA_MOUNTED
        val primary = android.os.Environment.getExternalStorageDirectory()
        if (isMounted && primary != null) {
            try {
                val stat = android.os.StatFs(primary.absolutePath)
                volumes.put(
                    JSONObject().apply {
                        put("path", primary.absolutePath)
                        put("totalBytes", stat.totalBytes)
                        put("freeBytes", stat.availableBytes)
                        put("usedBytes", stat.totalBytes - stat.availableBytes)
                    }
                )
            } catch (e: Exception) {
                // StatFs can fail on some volumes; report zero rather than crash.
            }
        }
        result.put("volumes", volumes)
        result.put("generatedAt", System.currentTimeMillis())
        return result
    }

    /** Recursive size of a directory. Returns 0 on any failure. */
    private fun dirSize(dir: java.io.File?): Long {
        if (dir == null || !dir.exists()) return 0L
        var total = 0L
        val stack = ArrayDeque<java.io.File>()
        stack.add(dir)
        while (stack.isNotEmpty()) {
            val current = stack.removeLast()
            val files = current.listFiles() ?: continue
            for (f in files) {
                if (f.isDirectory) stack.add(f) else total += f.length()
            }
        }
        return total
    }

    /**
     * Scan app-sandbox cache directories for cleanable items.
     * Read-only: builds a preview; nothing is deleted here.
     */
    fun scanAppCache(): JSONObject {
        val items = JSONArray()
        var totalBytes = 0L
        var totalFiles = 0

        val candidates = listOfNotNull(
            context.cacheDir,
            context.externalCacheDir
        )

        for (root in candidates) {
            val stack = ArrayDeque<java.io.File>()
            stack.add(root)
            while (stack.isNotEmpty()) {
                val current = stack.removeLast()
                val children = current.listFiles() ?: continue
                for (f in children) {
                    if (f.isDirectory) {
                        stack.add(f)
                    } else {
                        totalBytes += f.length()
                        totalFiles++
                        items.put(
                            JSONObject().apply {
                                put("path", f.absolutePath)
                                put("sizeBytes", f.length())
                                put("category", "app-cache")
                            }
                        )
                    }
                }
            }
        }

        return JSONObject().apply {
            put("category", "app-cache")
            put("filesFound", totalFiles)
            put("spaceRecoverableBytes", totalBytes)
            put("items", items)
        }
    }

    /**
     * MediaStore query: read-only inventory of media volumes.
     * No deletion happens here — MediaStore deletions require
     * user confirmation via ContentResolver (createDeleteRequest).
     */
    fun scanMediaStore(): JSONObject {
        val result = JSONObject().apply {
            put("category", "media-store")
            put("filesFound", 0)
            put("spaceRecoverableBytes", 0)
        }
        // MediaStore data is reported for information only. Deleting user
        // media requires the user's explicit OS-level approval dialog
        // (MediaStore.createDeleteRequest) which is triggered from the
        // app UI, never silently from a web command.
        return result
    }

    /**
     * Duplicate detection within SAF-picked locations.
     * Uses size pre-filter + SHA-256 (streamed) to avoid loading
     * whole files into memory.
     */
    fun findDuplicates(uris: List<android.net.Uri>): JSONObject {
        val groups = JSONArray()
        val bySize = HashMap<Long, MutableList<android.net.Uri>>()

        // Pass 1: group by size.
        for (uri in uris) {
            try {
                val size = querySize(uri)
                if (size > 0) {
                    bySize.getOrPut(size) { mutableListOf() }.add(uri)
                }
            } catch (e: Exception) {
                // Unreadable URI — skip it.
            }
        }

        // Pass 2: hash only size-colliding files.
        for ((size, urisWithSize) in bySize) {
            if (urisWithSize.size < 2) continue
            val byHash = HashMap<String, MutableList<android.net.Uri>>()
            for (uri in urisWithSize) {
                val hash = sha256(uri)
                if (hash != null) {
                    byHash.getOrPut(hash) { mutableListOf() }.add(uri)
                }
            }
            for ((hash, matches) in byHash) {
                if (matches.size < 2) continue
                val paths = JSONArray()
                for (uri in matches) paths.put(uri.toString())
                groups.put(
                    JSONObject().apply {
                        put("fileHash", hash)
                        put("fileSize", size)
                        put("fileCount", matches.size)
                        put("totalSize", size * matches.size)
                        put("filePaths", paths)
                        // Retention rule (Phase 6): the first entry is
                        // always the retained copy on the server side too.
                        put("retainIndex", 0)
                    }
                )
            }
        }

        return JSONObject().apply {
            put("duplicateGroups", groups)
            put("groupCount", groups.length())
        }
    }

    /**
     * Execute a user-approved cleanup of app-cache files.
     * Only paths inside the app sandbox are eligible; anything else
     * is rejected. Returns a structured before/after report.
     */
    fun cleanupAppCache(paths: List<String>, confirm: Boolean): JSONObject {
        val before = storageAnalysis()
        var deleted = 0L
        var freed = 0L
        val errors = JSONArray()

        if (!confirm) {
            return JSONObject().apply {
                put("status", "rejected")
                put("reason", "confirmation-required")
            }
        }

        for (raw in paths) {
            try {
                val file = java.io.File(raw)
                if (isPathForbidden(file.absolutePath)) {
                    errors.put(JSONObject().put("path", raw).put("error", "forbidden-path"))
                    continue
                }
                // Only allow deletion inside the app's own cache dirs.
                val inCache = file.absolutePath.startsWith(context.cacheDir.absolutePath) ||
                    (context.externalCacheDir != null &&
                        file.absolutePath.startsWith(context.externalCacheDir!!.absolutePath))
                if (!inCache) {
                    errors.put(JSONObject().put("path", raw).put("error", "outside-sandbox"))
                    continue
                }
                val size = file.length()
                if (file.delete()) {
                    deleted++
                    freed += size
                } else {
                    errors.put(JSONObject().put("path", raw).put("error", "delete-failed"))
                }
            } catch (e: Exception) {
                errors.put(JSONObject().put("path", raw).put("error", e.message ?: "unknown"))
            }
        }

        val after = storageAnalysis()
        return JSONObject().apply {
            put("status", "completed")
            put("filesDeleted", deleted)
            put("spaceFreedBytes", freed)
            put("before", before)
            put("after", after)
            put("errors", errors)
        }
    }

    private fun querySize(uri: android.net.Uri): Long {
        context.contentResolver.openInputStream(uri)?.use { stream ->
            var total = 0L
            val buffer = ByteArray(8192)
            while (true) {
                val read = stream.read(buffer)
                if (read <= 0) break
                total += read
            }
            return total
        }
        return 0L
    }

    private fun sha256(uri: android.net.Uri): String? {
        return try {
            val digest = java.security.MessageDigest.getInstance("SHA-256")
            context.contentResolver.openInputStream(uri)?.use { stream ->
                val buffer = ByteArray(8192)
                while (true) {
                    val read = stream.read(buffer)
                    if (read <= 0) break
                    digest.update(buffer, 0, read)
                }
            }
            digest.digest().joinToString("") { "%02x".format(it) }
        } catch (e: Exception) {
            null
        }
    }
}
