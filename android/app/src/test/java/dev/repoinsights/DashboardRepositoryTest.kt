package dev.repoinsights

import java.io.IOException
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class DashboardRepositoryTest {
    private class MemoryCache : DashboardCache {
        var state: SavedState? = null
        override fun read() = state
        override fun write(state: SavedState) { this.state = state }
        override fun clear() { state = null }
    }

    @Test fun usesSavedSnapshotWhenServerFailsButClearsOnUnauthorized() {
        MockWebServer().use { server ->
            val cache = MemoryCache()
            val repo = DashboardRepository(cache, allowLocalHttp = true, now = { 12 })
            val identity = Credentials(server.url("/").toString(), "a".repeat(43))
            server.enqueue(MockResponse().setBody("""
                {"names":["owner/repo"],"start":"2025-01-01","end":"2025-01-02",
                "current":{"views":42,"clones":12,"stars":3},
                "previous":{"views":10,"clones":1,"stars":1},"daily":[]}
            """.trimIndent()))
            assertFalse(repo.refresh(identity).offline)
            assertEquals("Bearer ${identity.token}", server.takeRequest().getHeader("Authorization"))
            server.enqueue(MockResponse().setResponseCode(503))
            val offline = repo.refresh(identity)
            assertTrue(offline.offline)
            assertEquals(42L, offline.snapshot.stats.current.views)
            server.enqueue(MockResponse().setResponseCode(503))
            assertThrows(IOException::class.java) { repo.refresh(identity.copy(token = "b".repeat(43))) }
            server.enqueue(MockResponse().setResponseCode(401))
            assertThrows(SignInRequired::class.java) { repo.refresh(identity) }
            assertNull(cache.read())
        }
    }

    @Test fun registersPushDeviceWithBearerToken() {
        MockWebServer().use { server ->
            server.enqueue(MockResponse().setResponseCode(204))
            val identity = Credentials(server.url("/").toString(), "a".repeat(43))
            DashboardRepository(MemoryCache(), allowLocalHttp = true).registerDevice(identity, "test-fcm-token")
            val request = server.takeRequest()
            assertEquals("PUT", request.method)
            assertEquals("/api/device", request.path)
            assertEquals("Bearer ${identity.token}", request.getHeader("Authorization"))
            assertEquals("{\"token\":\"test-fcm-token\"}", request.body.readUtf8())
        }
    }
}
