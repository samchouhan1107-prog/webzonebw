package `in`.webzonebw.pccleaner.agent

// Part 1

import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.IBinder
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Foreground service that keeps the device paired and polls the
 * WebZoneBW server for commands while the app is in use.
 *
 * NOTE: Android 14+ restricts always-on foreground services; the app
 * deliberately runs the poll loop only while the user has the app open
 * (or a foreground notification they control). It does NOT silently
 * run in the background — this respects Google Play policy.
 */
class AgentService : Service() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private lateinit var identity: DeviceIdentity
    private lateinit var api: DeviceApi
    private lateinit var dispatcher: CommandDispatcher

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        identity = DeviceIdentity(this)
        api = DeviceApi(identity)
        val storage = StorageEngine(this)
        dispatcher = CommandDispatcher(this, storage, api)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        scope.launch {
            pollLoop()
        }
        return START_NOT_STICKY
    }

    private suspend fun pollLoop() {
        while (scope.isActive && identity.isPaired) {
            try {
                val commands = api.pollCommands()
                for (command in commands) {
                    dispatcher.handle(command)
                }
            } catch (e: Exception) {
                // Network/server errors — back off and try again.
                delay(30000L)
                continue
            }
            delay(identity.pollIntervalMs)
        }
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    companion object {
        fun start(context: Context) {
            val intent = Intent(context, AgentService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }
    }
}
