package dev.repoinsights

import com.google.gson.Gson
import com.google.gson.JsonParseException
import java.io.IOException
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

data class Credentials(
    val server: String,
    val token: String,
)

data class Totals(
    val views: Long,
    val clones: Long,
    val stars: Int,
)

data class Day(
    val day: String,
    val views: Long?,
    val clones: Long?,
    val stars: Int,
)

data class RepositoryOption(
    val id: String,
    val name: String,
)

data class Stats(
    val names: List<String>,
    val start: String,
    val end: String,
    val current: Totals,
    val previous: Totals,
    val daily: List<Day>,
    val repositories: List<RepositoryOption>,
)

private data class DashboardResponse(
    val names: List<String>?,
    val start: String?,
    val end: String?,
    val current: Totals?,
    val previous: Totals?,
    val daily: List<Day>?,
    val repositories: List<RepositoryOption>?,
) {
  fun toStats() =
      Stats(
          names ?: throw IOException("Missing repository names."),
          start ?: throw IOException("Missing start date."),
          end ?: throw IOException("Missing end date."),
          current ?: throw IOException("Missing current metrics."),
          previous ?: throw IOException("Missing previous metrics."),
          daily ?: throw IOException("Missing daily metrics."),
          repositories.orEmpty(),
      )
}

data class Snapshot(
    val stats: Stats,
    val savedAt: Long,
    val repoId: String?,
)

data class SavedState(
    val credentials: Credentials,
    val snapshot: Snapshot?,
)

data class DashboardResult(
    val snapshot: Snapshot,
    val offline: Boolean,
)

interface DashboardCache {
  fun read(): SavedState?

  fun write(state: SavedState)

  fun clear()
}

class RepositoryUnavailable :
    IOException("This repository is unavailable. Refresh to return to the overview.")

class SignInRequired : IOException("Your access token expired. Create a new one in the dashboard.")

class DashboardRepository(
    private val cache: DashboardCache,
    private val http: OkHttpClient = OkHttpClient.Builder().followRedirects(false).build(),
    private val gson: Gson = Gson(),
    private val allowLocalHttp: Boolean = false,
    private val now: () -> Long = System::currentTimeMillis,
) {
  @Synchronized
  fun refresh(
      credentials: Credentials,
      repoId: String? = null,
  ): DashboardResult {
    val base = baseUrl(credentials)
    val cached =
        cache
            .read()
            ?.takeIf { it.credentials == credentials }
            ?.snapshot
            ?.takeIf { it.repoId == repoId }
    val dashboardUrl =
        base
            .newBuilder()
            .addPathSegments("api/dashboard")
            .apply { repoId?.let { addQueryParameter("repo", it) } }
            .build()
    val request =
        Request.Builder()
            .url(dashboardUrl)
            .header("Authorization", "Bearer ${credentials.token}")
            .build()
    try {
      val stats =
          http.newCall(request).execute().use { response ->
            if (response.code == 401 || response.code == 403) {
              cache.clear()
              throw SignInRequired()
            }
            if (repoId != null && response.code == 404) {
              cache.write(SavedState(credentials, null))
              throw RepositoryUnavailable()
            }
            if (!response.isSuccessful)
                throw IOException("Dashboard request failed (${response.code}).")
            val raw = response.body?.string() ?: throw IOException("Missing dashboard response.")
            val parsed =
                try {
                  gson.fromJson(raw, DashboardResponse::class.java)
                } catch (error: JsonParseException) {
                  throw IOException("Invalid dashboard response.", error)
                }
            parsed?.toStats() ?: throw IOException("Invalid dashboard response.")
          }
      val snapshot = Snapshot(stats, now(), repoId)
      cache.write(SavedState(credentials, snapshot))
      return DashboardResult(snapshot, false)
    } catch (error: IOException) {
      if (error is SignInRequired || error is RepositoryUnavailable || cached == null) throw error
      return DashboardResult(cached, true)
    }
  }

  fun registerDevice(
      credentials: Credentials,
      token: String,
  ) {
    val request =
        Request.Builder()
            .url(baseUrl(credentials).newBuilder().addPathSegments("api/device").build())
            .header("Authorization", "Bearer ${credentials.token}")
            .put(
                gson
                    .toJson(mapOf("token" to token))
                    .toRequestBody("application/json".toMediaType()))
            .build()
    http.newCall(request).execute().use { response ->
      if (!response.isSuccessful) throw IOException("Push registration failed (${response.code}).")
    }
  }

  private fun baseUrl(credentials: Credentials): HttpUrl {
    val url = credentials.server.toHttpUrl()
    val local = url.host in listOf("localhost", "127.0.0.1", "10.0.2.2")
    require(url.isHttps || (allowLocalHttp && local)) { "Use an HTTPS server URL." }
    require(
        url.encodedPath == "/" &&
            url.query == null &&
            url.fragment == null &&
            url.username.isEmpty() &&
            url.password.isEmpty(),
    ) {
      "Enter the server origin without a path."
    }
    require(credentials.token.matches(Regex("[A-Za-z0-9_-]{43}"))) {
      "Enter the Android access token."
    }
    return url
  }
}
