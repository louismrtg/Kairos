package app.kairos.android

import android.util.Base64
import org.json.JSONObject
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Kairos Cross-Platform E2EE Crypto (v1)
 * Wire format: Base64( [0x01] || IV (12 bytes) || Ciphertext || GCM Tag (16 bytes) )
 * 100% byte-for-byte compatible with @kairos/shared (TypeScript) and crypto.rs (Windows Tauri).
 */
object KairosCrypto {
    private const val CRYPTO_VERSION_BYTE: Byte = 0x01
    private const val AES_KEY_BYTES = 32
    private const val AES_IV_BYTES = 12
    private const val GCM_TAG_BITS = 128

    private val secureRandom = SecureRandom()

    fun encryptSessionPayload(
        appId: String,
        appName: String,
        masterKeyBase64: String
    ): String {
        val keyBytes = Base64.decode(masterKeyBase64.trim(), Base64.DEFAULT)
        require(keyBytes.size == AES_KEY_BYTES) {
            "Invalid E2EE master key length: expected $AES_KEY_BYTES bytes, got ${keyBytes.size}"
        }

        val json = JSONObject().apply {
            put("appId", appId)
            put("appName", appName)
            put("windowTitle", JSONObject.NULL)
            put("isAfk", false)
        }.toString().toByteArray(Charsets.UTF_8)

        val iv = ByteArray(AES_IV_BYTES)
        secureRandom.nextBytes(iv)

        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        val keySpec = SecretKeySpec(keyBytes, "AES")
        val gcmSpec = GCMParameterSpec(GCM_TAG_BITS, iv)
        cipher.init(Cipher.ENCRYPT_MODE, keySpec, gcmSpec)

        val cipherAndTag = cipher.doFinal(json)
        val packet = ByteArray(1 + AES_IV_BYTES + cipherAndTag.size)
        packet[0] = CRYPTO_VERSION_BYTE
        System.arraycopy(iv, 0, packet, 1, AES_IV_BYTES)
        System.arraycopy(cipherAndTag, 0, packet, 1 + AES_IV_BYTES, cipherAndTag.size)

        return Base64.encodeToString(packet, Base64.NO_WRAP)
    }
}
