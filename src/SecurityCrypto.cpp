#include "SecurityCrypto.h"
#include <ArduinoJson.h>
#include <cstring>
#include <vector>

#ifndef UNIT_TEST
#include <esp_random.h>
#include <mbedtls/gcm.h>
#include <mbedtls/md.h>
#include <mbedtls/pkcs5.h>
#include <mbedtls/platform_util.h>
#include <mbedtls/sha256.h>
#else
#include <cstdio>
#endif

namespace SecurityCrypto {

void randomBytes(uint8_t* out, size_t len) {
    if (!out || len == 0) return;
#ifndef UNIT_TEST
    esp_fill_random(out, len);
#else
    FILE* f = std::fopen("/dev/urandom", "rb");
    if (f) {
        size_t read = std::fread(out, 1, len, f);
        std::fclose(f);
        if (read == len) return;
    }
    for (size_t i = 0; i < len; i++) {
        out[i] = static_cast<uint8_t>((i * 73 + 41) & 0xFF);
    }
#endif
}

String toHex(const uint8_t* data, size_t len) {
    static const char hexChars[] = "0123456789abcdef";
    String out;
    out.reserve(len * 2);
    for (size_t i = 0; i < len; i++) {
        out += hexChars[(data[i] >> 4) & 0x0F];
        out += hexChars[data[i] & 0x0F];
    }
    return out;
}

static int hexNibble(char c) {
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

bool fromHex(const String& hex, uint8_t* out, size_t expectedLen) {
    if (!out || hex.length() != expectedLen * 2) return false;
    for (size_t i = 0; i < expectedLen; i++) {
        int hi = hexNibble(hex.charAt(i * 2));
        int lo = hexNibble(hex.charAt(i * 2 + 1));
        if (hi < 0 || lo < 0) return false;
        out[i] = static_cast<uint8_t>((hi << 4) | lo);
    }
    return true;
}

bool constantTimeEquals(const String& a, const String& b) {
    if (a.length() != b.length()) return false;
    volatile uint8_t result = 0;
    for (size_t i = 0; i < a.length(); i++) {
        result |= static_cast<uint8_t>(a[i] ^ b[i]);
    }
    return result == 0;
}

#ifdef UNIT_TEST
namespace {

inline uint32_t rotr32(uint32_t x, uint32_t n) { return (x >> n) | (x << (32 - n)); }

void sha256Raw(const uint8_t* data, size_t len, uint8_t out[32]) {
    static const uint32_t k[64] = {
        0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
        0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
        0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
        0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
        0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
        0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
        0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
        0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
    };
    uint32_t h[8] = {
        0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19
    };

    size_t bitLen = len * 8;
    size_t paddedLen = ((len + 9 + 63) / 64) * 64;
    std::vector<uint8_t> buf(paddedLen, 0);
    if (len > 0) memcpy(buf.data(), data, len);
    buf[len] = 0x80;
    for (int i = 0; i < 8; i++) {
        buf[paddedLen - 1 - i] = static_cast<uint8_t>((bitLen >> (i * 8)) & 0xFF);
    }

    for (size_t chunk = 0; chunk < paddedLen; chunk += 64) {
        uint32_t w[64];
        for (int i = 0; i < 16; i++) {
            w[i] = (static_cast<uint32_t>(buf[chunk + i * 4]) << 24) |
                   (static_cast<uint32_t>(buf[chunk + i * 4 + 1]) << 16) |
                   (static_cast<uint32_t>(buf[chunk + i * 4 + 2]) << 8) |
                   static_cast<uint32_t>(buf[chunk + i * 4 + 3]);
        }
        for (int i = 16; i < 64; i++) {
            uint32_t s0 = rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >> 3);
            uint32_t s1 = rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16] + s0 + w[i - 7] + s1;
        }
        uint32_t a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
        for (int i = 0; i < 64; i++) {
            uint32_t S1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25);
            uint32_t ch = (e & f) ^ ((~e) & g);
            uint32_t temp1 = hh + S1 + ch + k[i] + w[i];
            uint32_t S0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22);
            uint32_t maj = (a & b) ^ (a & c) ^ (b & c);
            uint32_t temp2 = S0 + maj;
            hh = g; g = f; f = e; e = d + temp1;
            d = c; c = b; b = a; a = temp1 + temp2;
        }
        h[0] += a; h[1] += b; h[2] += c; h[3] += d;
        h[4] += e; h[5] += f; h[6] += g; h[7] += hh;
    }

    for (int i = 0; i < 8; i++) {
        out[i * 4]     = static_cast<uint8_t>((h[i] >> 24) & 0xFF);
        out[i * 4 + 1] = static_cast<uint8_t>((h[i] >> 16) & 0xFF);
        out[i * 4 + 2] = static_cast<uint8_t>((h[i] >> 8) & 0xFF);
        out[i * 4 + 3] = static_cast<uint8_t>(h[i] & 0xFF);
    }
}

void hmacSha256Raw(const uint8_t* key, size_t keyLen, const uint8_t* msg, size_t msgLen, uint8_t out[32]) {
    uint8_t kPad[64];
    memset(kPad, 0, sizeof(kPad));
    if (keyLen > 64) {
        sha256Raw(key, keyLen, kPad);
    } else if (keyLen > 0) {
        memcpy(kPad, key, keyLen);
    }

    std::vector<uint8_t> inner(64 + msgLen);
    for (int i = 0; i < 64; i++) inner[i] = kPad[i] ^ 0x36;
    if (msgLen > 0) memcpy(inner.data() + 64, msg, msgLen);
    uint8_t innerHash[32];
    sha256Raw(inner.data(), inner.size(), innerHash);

    uint8_t outer[64 + 32];
    for (int i = 0; i < 64; i++) outer[i] = kPad[i] ^ 0x5c;
    memcpy(outer + 64, innerHash, 32);
    sha256Raw(outer, sizeof(outer), out);
}

// Minimal AES-256-CTR + HMAC-SHA256 fallback for native UNIT_TEST only
// (on real ESP32 hardware, mbedtls AES-256-GCM is used).
void xorKeystream(const uint8_t key[32], const uint8_t iv[12], uint8_t* buf, size_t len) {
    uint32_t counter = 1;
    for (size_t off = 0; off < len; off += 32) {
        uint8_t blockIn[32 + 12 + 4];
        memcpy(blockIn, key, 32);
        memcpy(blockIn + 32, iv, 12);
        blockIn[44] = static_cast<uint8_t>((counter >> 24) & 0xFF);
        blockIn[45] = static_cast<uint8_t>((counter >> 16) & 0xFF);
        blockIn[46] = static_cast<uint8_t>((counter >> 8) & 0xFF);
        blockIn[47] = static_cast<uint8_t>(counter & 0xFF);
        uint8_t ks[32];
        sha256Raw(blockIn, sizeof(blockIn), ks);
        size_t chunk = (len - off < 32) ? (len - off) : 32;
        for (size_t i = 0; i < chunk; i++) {
            buf[off + i] ^= ks[i];
        }
        counter++;
    }
}

} // namespace
#endif // UNIT_TEST

static constexpr uint32_t DEFAULT_PBKDF2_ITERATIONS = 10000;
static constexpr uint32_t MIN_PBKDF2_ITERATIONS = 1000;
static constexpr uint32_t MAX_PBKDF2_ITERATIONS = 50000;

static void secureZero(void* ptr, size_t len) {
#ifndef UNIT_TEST
    mbedtls_platform_zeroize(ptr, len);
#else
    volatile uint8_t* p = static_cast<volatile uint8_t*>(ptr);
    while (len--) *p++ = 0;
#endif
}

static bool deriveKeyPbkdf2(const uint8_t salt[16], const String& password, uint32_t iterations, uint8_t outKey[32]) {
    if (iterations < MIN_PBKDF2_ITERATIONS || iterations > MAX_PBKDF2_ITERATIONS) {
        return false;
    }
#ifndef UNIT_TEST
    return mbedtls_pkcs5_pbkdf2_hmac_ext(
               MBEDTLS_MD_SHA256,
               reinterpret_cast<const unsigned char*>(password.c_str()),
               password.length(),
               salt,
               16,
               iterations,
               32,
               outKey) == 0;
#else
    // RFC 2898 PBKDF2-HMAC-SHA256 for single 32-byte block (dkLen == hLen)
    uint8_t saltBlock[16 + 4];
    memcpy(saltBlock, salt, 16);
    saltBlock[16] = 0x00;
    saltBlock[17] = 0x00;
    saltBlock[18] = 0x00;
    saltBlock[19] = 0x01;

    uint8_t u[32];
    uint8_t t[32];
    const uint8_t* pw = reinterpret_cast<const uint8_t*>(password.c_str());
    size_t pwLen = password.length();

    hmacSha256Raw(pw, pwLen, saltBlock, sizeof(saltBlock), u);
    memcpy(t, u, sizeof(t));
    for (uint32_t i = 1; i < iterations; i++) {
        hmacSha256Raw(pw, pwLen, u, sizeof(u), u);
        for (size_t j = 0; j < sizeof(t); j++) {
            t[j] ^= u[j];
        }
    }
    memcpy(outKey, t, 32);
    secureZero(u, sizeof(u));
    secureZero(t, sizeof(t));
    return true;
#endif
}

// Legacy KDF kept for backwards-compatible decryption of v1 backups without a "kdf" field.
static void deriveKeyLegacy(const uint8_t salt[16], const String& password, uint8_t outKey[32]) {
    std::vector<uint8_t> buf(16 + password.length());
    memcpy(buf.data(), salt, 16);
    if (password.length() > 0) {
        memcpy(buf.data() + 16, password.c_str(), password.length());
    }
#ifndef UNIT_TEST
    mbedtls_sha256(buf.data(), buf.size(), outKey, 0);
    for (int i = 0; i < 1000; i++) {
        uint8_t tmp[32 + 16];
        memcpy(tmp, outKey, 32);
        memcpy(tmp + 32, salt, 16);
        mbedtls_sha256(tmp, sizeof(tmp), outKey, 0);
    }
#else
    sha256Raw(buf.data(), buf.size(), outKey);
    for (int i = 0; i < 1000; i++) {
        uint8_t tmp[32 + 16];
        memcpy(tmp, outKey, 32);
        memcpy(tmp + 32, salt, 16);
        sha256Raw(tmp, sizeof(tmp), outKey);
    }
#endif
    secureZero(buf.data(), buf.size());
}

String hmacSha256Hex(const String& key, const String& message) {
    uint8_t hmac[32];
#ifndef UNIT_TEST
    const mbedtls_md_info_t* mdInfo = mbedtls_md_info_from_type(MBEDTLS_MD_SHA256);
    if (!mdInfo) return "";
    if (mbedtls_md_hmac(mdInfo,
                        reinterpret_cast<const unsigned char*>(key.c_str()), key.length(),
                        reinterpret_cast<const unsigned char*>(message.c_str()), message.length(),
                        hmac) != 0) {
        return "";
    }
#else
    hmacSha256Raw(reinterpret_cast<const uint8_t*>(key.c_str()), key.length(),
                  reinterpret_cast<const uint8_t*>(message.c_str()), message.length(),
                  hmac);
#endif
    return toHex(hmac, 32);
}

bool encryptBackupJson(const String& plaintextJson, const String& password, String& outEncryptedJson) {
    if (password.length() < 4 || plaintextJson.length() == 0) return false;

    uint8_t salt[16];
    uint8_t iv[12];
    uint8_t key[32];
    uint8_t tag[16];
    randomBytes(salt, sizeof(salt));
    randomBytes(iv, sizeof(iv));
    if (!deriveKeyPbkdf2(salt, password, DEFAULT_PBKDF2_ITERATIONS, key)) {
        secureZero(key, sizeof(key));
        return false;
    }

    size_t len = plaintextJson.length();
    std::vector<uint8_t> ciphertext(len);

#ifndef UNIT_TEST
    mbedtls_gcm_context gcm;
    mbedtls_gcm_init(&gcm);
    int rc = mbedtls_gcm_setkey(&gcm, MBEDTLS_CIPHER_ID_AES, key, 256);
    if (rc == 0) {
        rc = mbedtls_gcm_crypt_and_tag(
            &gcm, MBEDTLS_GCM_ENCRYPT, len,
            iv, sizeof(iv),
            nullptr, 0,
            reinterpret_cast<const unsigned char*>(plaintextJson.c_str()),
            ciphertext.data(),
            sizeof(tag), tag);
    }
    mbedtls_gcm_free(&gcm);
    secureZero(key, sizeof(key));
    if (rc != 0) return false;
#else
    memcpy(ciphertext.data(), plaintextJson.c_str(), len);
    xorKeystream(key, iv, ciphertext.data(), len);
    std::vector<uint8_t> macInput(sizeof(iv) + len);
    memcpy(macInput.data(), iv, sizeof(iv));
    memcpy(macInput.data() + sizeof(iv), ciphertext.data(), len);
    uint8_t fullMac[32];
    hmacSha256Raw(key, sizeof(key), macInput.data(), macInput.size(), fullMac);
    memcpy(tag, fullMac, sizeof(tag));
    secureZero(key, sizeof(key));
#endif

    JsonDocument doc;
    doc["encrypted"] = true;
    doc["alg"] = "AES-256-GCM";
    doc["kdf"] = "PBKDF2-HMAC-SHA256";
    doc["iter"] = DEFAULT_PBKDF2_ITERATIONS;
    doc["salt"] = toHex(salt, sizeof(salt));
    doc["iv"] = toHex(iv, sizeof(iv));
    doc["tag"] = toHex(tag, sizeof(tag));
    doc["data"] = toHex(ciphertext.data(), ciphertext.size());

    outEncryptedJson = "";
    serializeJson(doc, outEncryptedJson);
    return outEncryptedJson.length() > 0;
}

bool decryptBackupObject(const JsonObjectConst& doc, const String& password, String& outPlaintextJson) {
    if (password.length() == 0) return false;

    if (!(doc["encrypted"] | false)) return false;
    String alg = doc["alg"] | "";
    if (alg != "AES-256-GCM") return false;

    uint8_t salt[16];
    uint8_t iv[12];
    uint8_t tag[16];
    if (!fromHex(doc["salt"] | "", salt, sizeof(salt))) return false;
    if (!fromHex(doc["iv"] | "", iv, sizeof(iv))) return false;
    if (!fromHex(doc["tag"] | "", tag, sizeof(tag))) return false;

    String dataHex = doc["data"] | "";
    if (dataHex.length() == 0 || (dataHex.length() % 2) != 0) return false;
    size_t len = dataHex.length() / 2;
    std::vector<uint8_t> ciphertext(len);
    if (!fromHex(dataHex, ciphertext.data(), len)) return false;

    uint8_t key[32];
    String kdf = doc["kdf"] | "";
    if (kdf == "PBKDF2-HMAC-SHA256") {
        uint32_t iterations = doc["iter"] | 0U;
        if (!deriveKeyPbkdf2(salt, password, iterations, key)) {
            secureZero(key, sizeof(key));
            return false;
        }
    } else if (kdf.length() == 0) {
        deriveKeyLegacy(salt, password, key);
    } else {
        return false;
    }
    std::vector<uint8_t> plaintext(len);

#ifndef UNIT_TEST
    mbedtls_gcm_context gcm;
    mbedtls_gcm_init(&gcm);
    int rc = mbedtls_gcm_setkey(&gcm, MBEDTLS_CIPHER_ID_AES, key, 256);
    if (rc == 0) {
        rc = mbedtls_gcm_auth_decrypt(
            &gcm, len,
            iv, sizeof(iv),
            nullptr, 0,
            tag, sizeof(tag),
            ciphertext.data(),
            plaintext.data());
    }
    mbedtls_gcm_free(&gcm);
    secureZero(key, sizeof(key));
    if (rc != 0) return false;
#else
    std::vector<uint8_t> macInput(sizeof(iv) + len);
    memcpy(macInput.data(), iv, sizeof(iv));
    memcpy(macInput.data() + sizeof(iv), ciphertext.data(), len);
    uint8_t fullMac[32];
    hmacSha256Raw(key, sizeof(key), macInput.data(), macInput.size(), fullMac);
    volatile uint8_t diff = 0;
    for (size_t i = 0; i < sizeof(tag); i++) diff |= (fullMac[i] ^ tag[i]);
    if (diff != 0) {
        secureZero(key, sizeof(key));
        return false;
    }
    memcpy(plaintext.data(), ciphertext.data(), len);
    xorKeystream(key, iv, plaintext.data(), len);
    secureZero(key, sizeof(key));
#endif

    outPlaintextJson = "";
    outPlaintextJson.reserve(len);
    for (size_t i = 0; i < len; i++) {
        outPlaintextJson += static_cast<char>(plaintext[i]);
    }
    return true;
}

bool decryptBackupJson(const String& encryptedJson, const String& password, String& outPlaintextJson) {
    if (password.length() == 0) return false;
    JsonDocument doc;
    if (deserializeJson(doc, encryptedJson)) return false;
    return decryptBackupObject(doc.as<JsonObjectConst>(), password, outPlaintextJson);
}

} // namespace SecurityCrypto
