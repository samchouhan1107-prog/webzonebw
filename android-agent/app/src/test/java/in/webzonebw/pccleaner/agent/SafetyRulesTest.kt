package `in`.webzonebw.pccleaner.agent

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Unit tests for the safety-critical rules of the Android agent.
 * These run on the JVM (no device needed) via `./gradlew test`.
 */
class SafetyRulesTest {

    // ---- StorageEngine.isPathForbidden ----

    @Test
    fun `system directories are forbidden`() {
        assertTrue(StorageEngine.isPathForbidden("/system/bin/sh"))
        assertTrue(StorageEngine.isPathForbidden("/vendor/etc/firmware"))
        assertTrue(StorageEngine.isPathForbidden("/data/system/users/0"))
        assertTrue(StorageEngine.isPathForbidden("/data/dalvik-cache/arm"))
    }

    @Test
    fun `app cache directories are allowed`() {
        // These paths are only ever checked after the sandbox containment
        // test, but the forbidden-list itself must not reject them.
        assertFalse(StorageEngine.isPathForbidden("/data/user/0/in.webzonebw.pccleaner.agent/cache"))
        assertFalse(StorageEngine.isPathForbidden("/storage/emulated/0/Android/data/in.webzonebw.pccleaner.agent/cache"))
    }

    @Test
    fun `empty and relative paths are handled`() {
        assertFalse(StorageEngine.isPathForbidden(""))
        // A relative path cannot match the absolute prefixes.
        assertFalse(StorageEngine.isPathForbidden("cache/foo"))
    }

    @Test
    fun `case variations of system paths are blocked`() {
        assertTrue(StorageEngine.isPathForbidden("/SYSTEM/ETC"))
        assertTrue(StorageEngine.isPathForbidden("/Data/System"))
    }

    // ---- Pairing code format assumptions (server contract) ----

    @Test
    fun `device api default poll interval matches server`() {
        assertEquals(15000L, DeviceApi.DEFAULT_POLL_INTERVAL_MS)
    }
}
