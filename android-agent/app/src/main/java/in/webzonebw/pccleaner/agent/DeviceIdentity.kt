package `in`.webzonebw.pccleaner.agent

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

// Part 1
class DeviceIdentity(context: Context) {

    private val prefs: SharedPreferences = EncryptedSharedPreferences.create(
        context,
        "webzonebw_pccleaner_secure_prefs",
        MasterKey.Builder(context)
            .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
            .build(),
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
    )

    private companion object Keys {
        const val KEY_SERVER = "server_base_url"
        const val KEY_DEVICE_ID = "device_id"
        const val KEY_TOKEN = "device_token"
        const val KEY_TOKEN_EXPIRES = "token_expires_at"
        const val KEY_POLL_INTERVAL = "poll_interval_ms"
        const val DEFAULT_POLL_MS = 15000L
    }

    var serverBaseUrl: String?
        get() = prefs.getString(KEY_SERVER, null)
        private set(value) {
            prefs.edit().putString(KEY_SERVER, value).apply()
        }

    var deviceId: String?
        get() = prefs.getString(KEY_DEVICE_ID, null)
        private set(value) {
            prefs.edit().putString(KEY_DEVICE_ID, value).apply()
        }

    var deviceToken: String?
        get() = prefs.getString(KEY_TOKEN, null)
        private set(value) {
            prefs.edit().putString(KEY_TOKEN, value).apply()
        }

    var tokenExpiresAt: String?
        get() = prefs.getString(KEY_TOKEN_EXPIRES, null)
        private set(value) {
            prefs.edit().putString(KEY_TOKEN_EXPIRES, value).apply()
        }

    var pollIntervalMs: Long
        get() = prefs.getLong(KEY_POLL_INTERVAL, DEFAULT_POLL_MS)
        private set(value) {
            prefs.edit().putLong(KEY_POLL_INTERVAL, value).apply()
        }

    val isPaired: Boolean
        get() = !serverBaseUrl.isNullOrEmpty() && !deviceId.isNullOrEmpty() && !deviceToken.isNullOrEmpty()

    fun save(serverBaseUrl: String, deviceId: String, deviceToken: String, tokenExpiresAt: String, pollIntervalMs: Long) {
        this.serverBaseUrl = serverBaseUrl
        this.deviceId = deviceId
        this.deviceToken = deviceToken
        this.tokenExpiresAt = tokenExpiresAt
        this.pollIntervalMs = pollIntervalMs
    }

    fun clear() {
        prefs.edit().clear().apply()
    }
}
