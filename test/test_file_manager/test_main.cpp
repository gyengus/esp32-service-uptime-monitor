#include <unity.h>
#include <Arduino.h>
#include <ArduinoFake.h>
#include "FileManager.h"
#include "ESPAsyncWebServer.h"
#include "WebSecurity.h"

#include "../mocks/MockGlobals.cpp"

static AsyncWebServer* fmServer = nullptr;
static FileManager* fm = nullptr;
static fs::FS* testFs = nullptr;

void setUp(void) {
    isConfigFunctionsEnabled = true;
    isAPMode = false;

    if (fm) delete fm;
    if (fmServer) delete fmServer;
    if (testFs) delete testFs;
    testFs = new fs::FS();
    fmServer = new AsyncWebServer(80);
    fm = new FileManager(*testFs, "/web");
    fm->setAvailabilityCheck([]() { return true; });
    fm->setAuthCheck([](AsyncWebServerRequest *request) {
        if (!isConfigFunctionsEnabled && !isAPMode) return false;
        if (request != nullptr && !WebSecurity::isRequestOriginTrusted(request)) return false;
        return true;
    });
    fm->registerHandlers(*fmServer);
}

void tearDown(void) {
    delete fm;
    fm = nullptr;
    delete fmServer;
    fmServer = nullptr;
    delete testFs;
    testFs = nullptr;
}

// Verify auth check blocks unauthenticated requests and cross-site CSRF origins
void test_file_manager_auth_and_csrf_protection(void) {
    isConfigFunctionsEnabled = false;
    isAPMode = false;

    AsyncWebServerRequest unauthReq;
    TEST_ASSERT_TRUE(fmServer->dispatch("/list", HTTP_GET, &unauthReq));
    TEST_ASSERT_EQUAL_INT(403, unauthReq.lastCode);

    // Cross-site Origin must be rejected even when config mode is enabled
    isConfigFunctionsEnabled = true;
    AsyncWebServerRequest csrfReq;
    csrfReq.setHeader("Host", "localhost");
    csrfReq.setHeader("Origin", "http://evil.example");
    TEST_ASSERT_TRUE(fmServer->dispatchUpload("/upload", HTTP_POST, &csrfReq, "note.txt", "hello"));
    TEST_ASSERT_EQUAL_INT(403, csrfReq.lastCode);
}

// Verify protected system files and executable web extensions (.html, .js, .css, .svg) are blocked
void test_file_manager_protected_files_and_path_traversal(void) {
    const char* blockedNames[] = {
        "index.html", "config.html", "fileManager.html", "api-docs.html",
        "openapi.yaml", "license", "app.js", "evil.html", "evil.js",
        "evil.css", "evil.svg", "firmware.bin", "../escape.txt", "sub/file.txt"
    };

    for (const char* name : blockedNames) {
        AsyncWebServerRequest req;
        TEST_ASSERT_TRUE(fmServer->dispatchUpload("/upload", HTTP_POST, &req, name, "payload"));
        TEST_ASSERT_TRUE(testFs->mockFiles.empty());

        AsyncWebServerRequest delReq;
        delReq.setParam("file", name);
        TEST_ASSERT_TRUE(fmServer->dispatch("/delete", HTTP_DELETE, &delReq));
        TEST_ASSERT_EQUAL_INT(403, delReq.lastCode);
    }

    // Path traversal in query parameter 'path' must be rejected
    AsyncWebServerRequest traversalList;
    traversalList.setParam("path", "../etc");
    TEST_ASSERT_TRUE(fmServer->dispatch("/list", HTTP_GET, &traversalList));
    TEST_ASSERT_EQUAL_INT(403, traversalList.lastCode);

    AsyncWebServerRequest traversalDownload;
    traversalDownload.setParam("file", "../config.json");
    TEST_ASSERT_TRUE(fmServer->dispatch("/download", HTTP_GET, &traversalDownload));
    TEST_ASSERT_EQUAL_INT(403, traversalDownload.lastCode);

    // Safe text/json asset upload succeeds
    AsyncWebServerRequest safeReq;
    TEST_ASSERT_TRUE(fmServer->dispatchUpload("/upload", HTTP_POST, &safeReq, "custom-note.txt", "ok"));
    TEST_ASSERT_EQUAL_INT(200, safeReq.lastCode);
    TEST_ASSERT_TRUE(testFs->exists("/web/custom-note.txt"));
}

// Verify /mkdir input validation rejects traversal, invalid chars, and missing dir parameter
void test_file_manager_mkdir_validation(void) {
    AsyncWebServerRequest missingDir;
    TEST_ASSERT_TRUE(fmServer->dispatch("/mkdir", HTTP_POST, &missingDir));
    TEST_ASSERT_EQUAL_INT(400, missingDir.lastCode);

    AsyncWebServerRequest badDir;
    badDir.setParam("dir", "bad dir!");
    TEST_ASSERT_TRUE(fmServer->dispatch("/mkdir", HTTP_POST, &badDir));
    TEST_ASSERT_EQUAL_INT(403, badDir.lastCode);

    AsyncWebServerRequest traversalDir;
    traversalDir.setParam("dir", "..");
    TEST_ASSERT_TRUE(fmServer->dispatch("/mkdir", HTTP_POST, &traversalDir));
    TEST_ASSERT_EQUAL_INT(403, traversalDir.lastCode);
}

int main(int argc, char **argv) {
    UNITY_BEGIN();
    RUN_TEST(test_file_manager_auth_and_csrf_protection);
    RUN_TEST(test_file_manager_protected_files_and_path_traversal);
    RUN_TEST(test_file_manager_mkdir_validation);
    return UNITY_END();
}
