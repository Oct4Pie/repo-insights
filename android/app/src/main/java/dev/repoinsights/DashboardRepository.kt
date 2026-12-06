package dev.repoinsights

import com.google.gson.Gson
import java.io.IOException
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.MediaType.Companion.toMediaType

data class Credentials(val server: String, val token: String)
data class Totals(val views: Long, val clones: Long, val stars: Int)
data class Day(val day: String, val views: Int?, val clones: Int?, val stars: Int)
data class Stats(
    val names: List<String>,
    val start: String,
    val end: String,
    val current: Totals,
    val previous: Totals,
    val daily: List<Day>,
)
data class Snapshot(val stats: Stats, val savedAt: Long)
data class SavedState(val credentials: Credentials, val snapshot: Snapshot?)
data class DashboardResult(val snapshot: Snapshot, val offline: Boolean)

interface DashboardCache {
    fun read(): SavedState?
    fun write(state: SavedState)
    fun clear()
}

class SignInRequired : IOException("Your access token expired. Create a new one in the dashboard.")

class DashboardRepository(
    private val cache: DashboardCache,
    private val http: OkHttpClient = OkHttpClient.Builder().followRedirects(false).build(),
    private val gson: Gson = Gson(),
    private val allowLocalHttp: Boolean = false,
    private val now: () -> Long = System::currentTimeMillis,
) {
    @Synchronized
    fun refresh(credentials: Credentials): DashboardResult {
        val base = baseUrl(credentials)
        val cached = cache.read()?.takeIf { it.credentials == credentials }?.snapshot
        val request = Request.Builder()
            .url(base.newBuilder().addPathSegments("api/dashboard").build())
            .header("Authorization", "Bearer ${credentials.token}")
            .build()
        try {
            val stats = http.newCall(request).execute().use { response ->
                if (response.code == 401 || response.code == 403) {
                    cache.clear()
                    throw SignInRequired()
                }
                if (!response.isSuccessful) throw IOException("Dashboard request failed (${response.code}).")
                val raw = response.body?.string() ?: throw IOException("Missing dashboard response.")
                gson.fromJson(raw, Stats::class.java)
                    ?.takeIf { it.daily != null && it.names != null && it.current != null && it.previous != null }
                    ?: throw IOException("Invalid dashboard response.")
            }
            val snapshot = Snapshot(stats, now())
            cache.write(SavedState(credentials, snapshot))
            return DashboardResult(snapshot, false)
        } catch (error: IOException) {
            if (error is SignInRequired || cached == null) throw error
            return DashboardResult(cached, true)
        }
    }

    fun registerDevice(credentials: Credentials, token: String) {
        val request = Request.Builder()
            .url(baseUrl(credentials).newBuilder().addPathSegments("api/device").build())
            .header("Authorization", "Bearer ${credentials.token}")
            .put(gson.toJson(mapOf("token" to token)).toRequestBody("application/json".toMediaType()))
            .build()
        http.newCall(request).execute().use { response ->
            if (!response.isSuccessful) throw IOException("Push registration failed (${response.code}).")
        }
    }

    private fun baseUrl(credentials: Credentials): HttpUrl {
        val url = credentials.server.toHttpUrl()
        val local = url.host in listOf("localhost", "127.0.0.1", "10.0.2.2")
        require(url.isHttps || (allowLocalHttp && local)) { "Use an HTTPS server URL." }
        require(url.encodedPath == "/" && url.query == null && url.fragment == null &&
                url.username.isEmpty() && url.password.isEmpty()) { "Enter the server origin without a path." }
        require(credentials.token.matches(Regex("[A-Za-z0-9_-]{43}"))) { "Enter the Android access token." }
        return url
    }
}
