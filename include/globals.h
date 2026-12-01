#ifndef _GLOBALS_H_
#define _GLOBALS_H_

#ifdef UNIT_TEST
#include "freertos/FreeRTOS.h"
#endif

#include <Ticker.h>
#include "driver/temperature_sensor.h"
#ifndef UNIT_TEST
#include "soc/soc_caps.h"
#endif

#if (defined(SOC_TEMP_SENSOR_SUPPORTED) && SOC_TEMP_SENSOR_SUPPORTED) || defined(UNIT_TEST)
#define HAS_TEMPERATURE_SENSOR 1
#endif

#define CONFIG_MODE_TIMEOUT_MS (10 * 60 * 1000UL)
#define CONFIG_MODE_MAX_LIFETIME_MS (30 * 60 * 1000UL)

extern volatile bool isConfigFunctionsEnabled;
extern bool isAPMode;
extern volatile bool shouldRestart;
extern volatile bool isOtaUpdating;
extern TaskHandle_t MonitoringTaskHandle;
extern temperature_sensor_handle_t temp_sensor;
extern unsigned long configModeLastActivity;
extern unsigned long configModeStartedAt;
void resetConfigModeActivity();
void startConfigModeSession();

inline uint32_t getConfigModeRemainingSeconds() {
    if (!isConfigFunctionsEnabled || isAPMode) {
        return 0;
    }
    unsigned long now = millis();
    unsigned long inactivityElapsed = now - configModeLastActivity;
    if (inactivityElapsed >= CONFIG_MODE_TIMEOUT_MS) {
        return 0;
    }
    unsigned long inactivityRemaining = CONFIG_MODE_TIMEOUT_MS - inactivityElapsed;
    if (configModeStartedAt == 0) {
        return (uint32_t)(inactivityRemaining / 1000UL);
    }
    unsigned long lifetimeElapsed = now - configModeStartedAt;
    if (lifetimeElapsed >= CONFIG_MODE_MAX_LIFETIME_MS) {
        return 0;
    }
    unsigned long lifetimeRemaining = CONFIG_MODE_MAX_LIFETIME_MS - lifetimeElapsed;
    unsigned long remaining = (inactivityRemaining < lifetimeRemaining) ? inactivityRemaining : lifetimeRemaining;
    return (uint32_t)(remaining / 1000UL);
}

#endif // _GLOBALS_H
