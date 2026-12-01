#include <unity.h>
#include <Arduino.h>
#include <ArduinoJson.h>
#include <ArduinoFake.h>
#include "SecurityCrypto.h"

#include "../mocks/MockGlobals.cpp"

void setUp(void) {}
void tearDown(void) {}

// Verify HMAC-SHA256 against RFC 4231 test vectors and long-key (>64 bytes) hashing
void test_hmac_sha256_rfc4231_and_edge_cases(void) {
    // RFC 4231 Test Case 2: key = "Jefe", data = "what do ya want for nothing?"
    String mac = SecurityCrypto::hmacSha256Hex("Jefe", "what do ya want for nothing?");
    TEST_ASSERT_EQUAL_STRING("5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843", mac.c_str());

    // Key > 64 bytes triggers SHA-256 key compression branch
    String longKey = "";
    for (int i = 0; i < 80; i++) longKey += "k";
    String longMac = SecurityCrypto::hmacSha256Hex(longKey, "test-message");
    TEST_ASSERT_EQUAL_UINT32(64, longMac.length());

    // Empty key & empty message still produce valid 64-char hex HMAC
    String emptyMac = SecurityCrypto::hmacSha256Hex("", "");
    TEST_ASSERT_EQUAL_STRING("b613679a0814d9ec772f95d778c35fc5ff1697c493715653c6c712144292c5ad", emptyMac.c_str());
}

// Verify hex encoding/decoding including uppercase, odd length, and invalid characters
void test_hex_and_constant_time_compare(void) {
    uint8_t raw[4] = {0x00, 0x0F, 0xA5, 0xFF};
    String hex = SecurityCrypto::toHex(raw, sizeof(raw));
    TEST_ASSERT_EQUAL_STRING("000fa5ff", hex.c_str());

    uint8_t decoded[4] = {0};
    TEST_ASSERT_TRUE(SecurityCrypto::fromHex("000FA5ff", decoded, 4));
    TEST_ASSERT_EQUAL_UINT8_ARRAY(raw, decoded, 4);

    // Invalid hex inputs
    TEST_ASSERT_FALSE(SecurityCrypto::fromHex("000fa5f", decoded, 4));   // odd/short length
    TEST_ASSERT_FALSE(SecurityCrypto::fromHex("000fa5fg", decoded, 4));  // non-hex char 'g'
    TEST_ASSERT_FALSE(SecurityCrypto::fromHex("000fa5/f", decoded, 4));  // non-hex char '/'
    TEST_ASSERT_FALSE(SecurityCrypto::fromHex("000fa5", decoded, 4));    // length mismatch

    // Constant-time comparison
    TEST_ASSERT_TRUE(SecurityCrypto::constantTimeEquals("", ""));
    TEST_ASSERT_TRUE(SecurityCrypto::constantTimeEquals("secret123", "secret123"));
    TEST_ASSERT_FALSE(SecurityCrypto::constantTimeEquals("secret123", "secret124"));
    TEST_ASSERT_FALSE(SecurityCrypto::constantTimeEquals("secret123", "secret12"));
}

// Verify backup encryption password boundaries, roundtrip, and tamper detection
void test_backup_encrypt_decrypt_boundaries_and_tampering(void) {
    String outEnc;
    String outPlain;

    // Password < 4 chars or empty plaintext must be rejected
    TEST_ASSERT_FALSE(SecurityCrypto::encryptBackupJson("{\"a\":1}", "", outEnc));
    TEST_ASSERT_FALSE(SecurityCrypto::encryptBackupJson("{\"a\":1}", "abc", outEnc));
    TEST_ASSERT_FALSE(SecurityCrypto::encryptBackupJson("", "abcd", outEnc));

    // Boundary: 4-character password succeeds and emits PBKDF2-HMAC-SHA256 metadata
    const String sample = "{\"config\":{\"hostname\":\"esp-test\",\"wifiPassword\":\"p@ss\"},\"entities\":[]}";
    TEST_ASSERT_TRUE(SecurityCrypto::encryptBackupJson(sample, "abcd", outEnc));
    {
        JsonDocument metaDoc;
        TEST_ASSERT_FALSE(deserializeJson(metaDoc, outEnc));
        TEST_ASSERT_EQUAL_STRING("PBKDF2-HMAC-SHA256", metaDoc["kdf"].as<const char*>());
        TEST_ASSERT_EQUAL_UINT32(10000, metaDoc["iter"].as<uint32_t>());
    }
    TEST_ASSERT_TRUE(SecurityCrypto::decryptBackupJson(outEnc, "abcd", outPlain));
    TEST_ASSERT_EQUAL_STRING(sample.c_str(), outPlain.c_str());

    // Wrong password or empty password fails
    TEST_ASSERT_FALSE(SecurityCrypto::decryptBackupJson(outEnc, "abce", outPlain));
    TEST_ASSERT_FALSE(SecurityCrypto::decryptBackupJson(outEnc, "", outPlain));

    // Corrupted JSON fields fail cleanly
    TEST_ASSERT_FALSE(SecurityCrypto::decryptBackupJson("not-json", "abcd", outPlain));
    TEST_ASSERT_FALSE(SecurityCrypto::decryptBackupJson("{\"encrypted\":false}", "abcd", outPlain));
    TEST_ASSERT_FALSE(SecurityCrypto::decryptBackupJson("{\"encrypted\":true,\"alg\":\"AES-128-GCM\"}", "abcd", outPlain));

    // Unknown KDF or out-of-bounds iteration counts are rejected
    {
        JsonDocument badKdfDoc;
        deserializeJson(badKdfDoc, outEnc);
        badKdfDoc["kdf"] = "UNKNOWN-KDF";
        TEST_ASSERT_FALSE(SecurityCrypto::decryptBackupObject(badKdfDoc.as<JsonObjectConst>(), "abcd", outPlain));

        badKdfDoc["kdf"] = "PBKDF2-HMAC-SHA256";
        badKdfDoc["iter"] = 999;
        TEST_ASSERT_FALSE(SecurityCrypto::decryptBackupObject(badKdfDoc.as<JsonObjectConst>(), "abcd", outPlain));

        badKdfDoc["iter"] = 50001;
        TEST_ASSERT_FALSE(SecurityCrypto::decryptBackupObject(badKdfDoc.as<JsonObjectConst>(), "abcd", outPlain));
    }

    // Tampered ciphertext fails tag verification
    JsonDocument doc;
    deserializeJson(doc, outEnc);
    String dataHex = doc["data"].as<String>();
    dataHex.setCharAt(0, dataHex.charAt(0) == 'a' ? 'b' : 'a');
    doc["data"] = dataHex;
    TEST_ASSERT_FALSE(SecurityCrypto::decryptBackupObject(doc.as<JsonObjectConst>(), "abcd", outPlain));

    // Invalid salt/iv/tag hex lengths
    doc["salt"] = "0011";
    TEST_ASSERT_FALSE(SecurityCrypto::decryptBackupObject(doc.as<JsonObjectConst>(), "abcd", outPlain));
}

int main(int argc, char **argv) {
    UNITY_BEGIN();
    RUN_TEST(test_hmac_sha256_rfc4231_and_edge_cases);
    RUN_TEST(test_hex_and_constant_time_compare);
    RUN_TEST(test_backup_encrypt_decrypt_boundaries_and_tampering);
    return UNITY_END();
}
