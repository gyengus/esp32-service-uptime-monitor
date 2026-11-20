#ifndef SECURITY_CRYPTO_H
#define SECURITY_CRYPTO_H

#include <Arduino.h>
#include <ArduinoJson.h>
#include <cstddef>
#include <cstdint>

namespace SecurityCrypto {

void randomBytes(uint8_t* out, size_t len);
String toHex(const uint8_t* data, size_t len);
bool fromHex(const String& hex, uint8_t* out, size_t expectedLen);
bool constantTimeEquals(const String& a, const String& b);

String hmacSha256Hex(const String& key, const String& message);

bool encryptBackupJson(const String& plaintextJson, const String& password, String& outEncryptedJson);
bool decryptBackupObject(const JsonObjectConst& doc, const String& password, String& outPlaintextJson);
bool decryptBackupJson(const String& encryptedJson, const String& password, String& outPlaintextJson);

} // namespace SecurityCrypto

#endif // SECURITY_CRYPTO_H
