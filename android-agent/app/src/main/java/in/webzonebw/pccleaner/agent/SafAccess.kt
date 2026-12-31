package `in`.webzonebw.pccleaner.agent

// Part 1

import android.content.Context
import android.net.Uri

/**
 * Manages SAF (Storage Access Framework) persisted permissions.
 *
 * SAF is the ONLY way this app touches user files outside its sandbox.
 * The user must actively pick folders/files through the system picker;
 * nothing is accessible without that explicit grant.
 */
object SafAccess {

    private const val PREFS = "webzonebw_saf_access"

    fun rememberUris(context: Context, uris: List<Uri>) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val encoder = prefs.edit()
        val combined = rememberedUris(context).map { it.toString() }.toMutableSet()
        combined.addAll(uris.map { it.toString() })
        encoder.putStringSet("uris", combined)
        encoder.apply()
    }

    fun rememberedUris(context: Context): List<Uri> {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val set = prefs.getStringSet("uris", emptySet()) ?: emptySet()
        return set.mapNotNull {
            try {
                Uri.parse(it)
            } catch (e: Exception) {
                null
            }
        }
    }

    fun forgetAll(context: Context) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        prefs.edit().clear().apply()
    }
}
