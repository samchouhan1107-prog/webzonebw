package `in`.webzonebw.pccleaner.agent

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.security.KeyStore
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

// Part 1
class DeviceApi(private val identity: DeviceIdentity) {

    companion object {
        const val DEFAULT_POLL_INTERVAL_MS = 15000L
    }

    private val client: OkHttpClient = build()

    class ApiException(val code: Int, message: String) : RuntimeException(message)

    private fun build(): OkHttpClient {
        val trustManagerFactory =
            TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm())
        trustManagerFactory.init(null as KeyStore?)
        val trustManager =
            trustManagerFactory.trustManagers.filterIsInstance<X509TrustManager>().first()

        val sslContext = SSLContext.getInstance("TLS")
        sslContext.init(null, arrayOf(trustManager), null)

        return OkHttpClient.Builder()
            .sslSocketFactory(sslContext.socketFactory, trustManager)
            .connectionSpecs(listOf(okhttp3.ConnectionSpec.RESTRICTED_TLS))
            .connectTimeout(10, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .retryOnConnectionFailure(true)
            .build()
    }

    private suspend fun post(
        path: String,
        body: JSONObject? = null,
        requiresAuth: Boolean = true
    ): JSONObject = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
        val url = "${identity.serverBaseUrl}$path"
        val requestBody = (body?.toString() ?: "{}")
            .toRequestBody("application/json; charset=utf-8".toMediaType())

        val builder = Request.Builder()
            .url(url)
            .post(requestBody)
            .addHeader("Accept", "application/json")

        if (requiresAuth) {
            val token = identity.deviceToken
                ?: throw ApiException(0, "Not paired - device token missing.")
            builder.addHeader("Authorization", "Bearer $token")
        }

        client.newCall(builder.build()).execute().use { response ->
            val text = response.body?.string().orEmpty()
            if (!response.isSuccessful) {
                throw ApiException(response.code, "Server error ${response.code}")
            }
            JSONObject(text)
        }
    }

    suspend fun registerWithPairingCode(
        pairingCode: String,
        platform: String,
        deviceName: String,
        model: String,
        osVersion: String,
        appVersion: String,
        capabilities: List<String>,
        permissions: Map<String, Boolean>
    ): RegisterResult {
        val body = JSONObject().apply {
            put("code", pairingCode)
            put("platform", platform)
            put("deviceName", deviceName)
            put("model", model)
            put("osVersion", osVersion)
            put("appVersion", appVersion)
            put("capabilities", JSONArray(capabilities))
            put("permissions", JSONObject(permissions))
        }
        val response = post("/api/pc-cleaner/device/register", body, requiresAuth = false)
        return RegisterResult(
            deviceId = response.getString("deviceId"),
            deviceToken = response.getString("deviceToken"),
            tokenExpiresAt = response.optString("tokenExpiresAt"),
            pollIntervalMs = response.optLong("pollIntervalMs", DEFAULT_POLL_INTERVAL_MS)
        )
    }

    suspend fun pollCommands(): List<CommandEnvelope> {
        val response = post("/api/pc-cleaner/device/poll")
        val commands = response.optJSONArray("commands") ?: return emptyList()
        val result = mutableListOf<CommandEnvelope>()
        for (i in 0 until commands.length()) {
            val obj = commands.optJSONObject(i) ?: continue
            result.add(
                CommandEnvelope(
                    commandId = obj.getString("commandId"),
                    type = obj.getString("type"),
                    payload = obj.optJSONObject("payload") ?: JSONObject()
                )
            )
        }
        return result
    }

    suspend fun submitResult(commandId: String, success: Boolean, result: JSONObject) {
        val body = JSONObject().apply {
            put("commandId", commandId)
            put("status", if (success) "completed" else "failed")
            put("result", result)
        }
        post("/api/pc-cleaner/device/result", body)
    }

    suspend fun updatePermissions(permissions: Map<String, Boolean>) {
        val body = JSONObject().apply {
            put("permissions", JSONObject(permissions))
        }
        post("/api/pc-cleaner/device/permissions", body)
    }

    data class RegisterResult(
        val deviceId: String,
        val deviceToken: String,
        val tokenExpiresAt: String,
        val pollIntervalMs: Long
    )

    data class CommandEnvelope(
        val commandId: String,
        val type: String,
        val payload: JSONObject
    )
}
