use aes_gcm::{
    aead::{Aead, KeyInit},
    Aes256Gcm, Nonce,
};
use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use rand::RngCore;
use serde::Serialize;

pub const CRYPTO_VERSION_BYTE: u8 = 0x01;
pub const AES_KEY_BYTES: usize = 32;
pub const AES_IV_BYTES: usize = 12;

/// Encrypts any JSON-serializable payload into the Kairos v1 E2EE wire format:
/// Base64( [0x01] || IV (12 bytes) || Ciphertext || GCM Tag (16 bytes) )
/// 100% byte-for-byte compatible with @kairos/shared (TypeScript) and KairosCrypto.kt (Android).
pub fn encrypt_json<T: Serialize>(payload: &T, master_key_base64: &str) -> Result<String, String> {
    let key_bytes = B64
        .decode(master_key_base64.trim())
        .map_err(|e| format!("Invalid master key base64: {e}"))?;
    if key_bytes.len() != AES_KEY_BYTES {
        return Err(format!(
            "Invalid master key length: expected {AES_KEY_BYTES} bytes, got {}",
            key_bytes.len()
        ));
    }

    let plaintext = serde_json::to_vec(payload)
        .map_err(|e| format!("Failed to serialize payload JSON: {e}"))?;

    let cipher = Aes256Gcm::new_from_slice(&key_bytes)
        .map_err(|e| format!("Failed to initialize AES-256-GCM cipher: {e}"))?;

    let mut iv = [0u8; AES_IV_BYTES];
    rand::thread_rng().fill_bytes(&mut iv);
    let nonce = Nonce::from_slice(&iv);

    let ciphertext = cipher
        .encrypt(nonce, plaintext.as_ref())
        .map_err(|e| format!("AES-256-GCM encryption failed: {e}"))?;

    let mut packet = Vec::with_capacity(1 + AES_IV_BYTES + ciphertext.len());
    packet.push(CRYPTO_VERSION_BYTE);
    packet.extend_from_slice(&iv);
    packet.extend_from_slice(&ciphertext);

    Ok(B64.encode(packet))
}

#[cfg(test)]
mod tests {
    use super::*;
    use aes_gcm::aead::Aead;

    #[test]
    fn wire_format_roundtrip() {
        let key_bytes = [7u8; 32];
        let key_b64 = B64.encode(key_bytes);

        #[derive(Serialize)]
        struct Sample {
            app_id: &'static str,
            title: &'static str,
        }

        let enc = encrypt_json(
            &Sample {
                app_id: "chrome.exe",
                title: "Overleaf — Maths MP*",
            },
            &key_b64,
        )
        .expect("encryption must succeed");

        let raw = B64.decode(enc).expect("valid base64");
        assert_eq!(raw[0], CRYPTO_VERSION_BYTE);
        let nonce = Nonce::from_slice(&raw[1..13]);
        let cipher = Aes256Gcm::new_from_slice(&key_bytes).unwrap();
        let plain = cipher.decrypt(nonce, &raw[13..]).expect("decryption must succeed");
        let text = String::from_utf8(plain).unwrap();
        assert!(text.contains("Overleaf — Maths MP*"));
    }
}
