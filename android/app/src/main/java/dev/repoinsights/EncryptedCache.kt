package dev.repoinsights

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import com.google.gson.Gson
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class EncryptedCache(
    context: Context,
) : DashboardCache {
  private val file = AtomicFile(File(context.noBackupFilesDir, "insights-cache"))
  private val gson = Gson()
  private val alias = "repo-insights-cache"
  private val tagBits = 128
  private val ivBytes = 12

  @Synchronized
  override fun read(): SavedState? =
      runCatching {
            val bytes = file.readFully()
            require(bytes.size > ivBytes)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(
                Cipher.DECRYPT_MODE,
                key(),
                GCMParameterSpec(tagBits, bytes.copyOfRange(0, ivBytes)))
            val json =
                cipher.doFinal(bytes.copyOfRange(ivBytes, bytes.size)).toString(Charsets.UTF_8)
            gson.fromJson(json, SavedState::class.java)
          }
          .getOrNull()

  @Synchronized
  override fun write(state: SavedState) {
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, key())
    require(cipher.iv.size == ivBytes)
    val bytes = cipher.iv + cipher.doFinal(gson.toJson(state).toByteArray())
    val stream = file.startWrite()
    try {
      stream.write(bytes)
      file.finishWrite(stream)
    } catch (error: Exception) {
      file.failWrite(stream)
      throw error
    }
  }

  @Synchronized
  override fun clear() {
    file.delete()
  }

  private fun key(): SecretKey {
    val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (store.getKey(alias, null) as? SecretKey)?.let {
      return it
    }
    return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        .apply {
          init(
              KeyGenParameterSpec.Builder(
                      alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                  .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                  .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                  .build(),
          )
        }
        .generateKey()
  }
}
