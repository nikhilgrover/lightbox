#pragma once
#include <Arduino.h>
#include <Preferences.h>
#include <WiFi.h>
#include <WiFiManager.h>

/**
 * Plug-and-Play Captive Portal Wi-Fi & Device Provisioning (NVS-backed).
 *
 * - On first boot (or when moving houses / switching routers), if the saved Wi-Fi
 *   isn't reachable within 15s, Lightbox automatically broadcasts a `Lightbox-Setup`
 *   hotspot (`192.168.4.1`).
 * - Join from any phone/laptop -> pick the new Wi-Fi + password (and optionally edit
 *   the Firebase Device Sync URL & API Key) -> saved permanently in ESP32 NVS flash.
 * - Hold the board's BOOT button (GPIO 0) for 5 seconds at any time to wipe saved
 *   Wi-Fi credentials and re-enter setup mode without a USB cable or re-flashing.
 */
struct RuntimeDeviceConfig {
  String syncUrl;
  String apiKey;
  String posixTz;
};

class LightboxWiFiPortal {
public:
  static constexpr int RESET_BUTTON_PIN = 0; // Standard ESP32-S3 BOOT button
  static constexpr unsigned long HOLD_RESET_MS = 5000;

  bool inPortalMode = false;

  void loadConfig(
    RuntimeDeviceConfig& cfg,
    const char* defaultSyncUrl,
    const char* defaultApiKey,
    const char* defaultTz
  ) {
    prefs.begin("lightbox", true);
    cfg.syncUrl = prefs.getString("syncUrl", defaultSyncUrl);
    cfg.apiKey = prefs.getString("apiKey", defaultApiKey);
    cfg.posixTz = prefs.getString("tz", defaultTz);
    prefs.end();
  }

  void saveConfig(const RuntimeDeviceConfig& cfg) {
    prefs.begin("lightbox", false);
    prefs.putString("syncUrl", cfg.syncUrl);
    prefs.putString("apiKey", cfg.apiKey);
    prefs.putString("tz", cfg.posixTz);
    prefs.end();
  }

  bool begin(
    RuntimeDeviceConfig& cfg,
    const char* fallbackSsid,
    const char* fallbackPass,
    void (*onEnterPortal)()
  ) {
    pinMode(RESET_BUTTON_PIN, INPUT_PULLUP);

    // Optional compile-time Wi-Fi fallback if user populated secrets.h
    bool hasFallback =
      fallbackSsid && strlen(fallbackSsid) > 0 &&
      strcmp(fallbackSsid, "YOUR_HOME_WIFI_SSID") != 0;

    WiFi.mode(WIFI_STA);
    WiFi.setHostname("lightbox");

    // If credentials already exist in NVS, let WiFiManager try them first
    WiFiManager wm;
    wm.setHostname("lightbox");
    wm.setConnectTimeout(15);
    wm.setConfigPortalTimeout(180); // Resume offline art/clock after 3 min if router is still booting
    wm.setDarkMode(true);
    wm.setTitle("Lightbox 64x64 Setup");

    // Custom fields so Firebase endpoint/key can also be updated from a phone
    char urlBuf[200];
    char keyBuf[96];
    strncpy(urlBuf, cfg.syncUrl.c_str(), sizeof(urlBuf) - 1);
    urlBuf[sizeof(urlBuf) - 1] = '\0';
    strncpy(keyBuf, cfg.apiKey.c_str(), sizeof(keyBuf) - 1);
    keyBuf[sizeof(keyBuf) - 1] = '\0';

    WiFiManagerParameter pSyncUrl("sync_url", "Firebase Sync URL", urlBuf, sizeof(urlBuf) - 1);
    WiFiManagerParameter pApiKey("api_key", "Device API Key", keyBuf, sizeof(keyBuf) - 1);
    wm.addParameter(&pSyncUrl);
    wm.addParameter(&pApiKey);

    bool shouldSaveParams = false;
    wm.setSaveParamsCallback([&shouldSaveParams]() {
      shouldSaveParams = true;
    });

    wm.setAPCallback([this, onEnterPortal](WiFiManager*) {
      inPortalMode = true;
      if (onEnterPortal) onEnterPortal();
    });

    // If no NVS Wi-Fi is saved yet AND user supplied compile-time credentials, try those once
    if (!wm.getWiFiIsSaved() && hasFallback) {
      WiFi.begin(fallbackSsid, fallbackPass);
      unsigned long start = millis();
      while (WiFi.status() != WL_CONNECTED && millis() - start < 10000) {
        delay(200);
      }
      if (WiFi.status() == WL_CONNECTED) {
        return true;
      }
    }

    bool connected = wm.autoConnect("Lightbox-Setup");
    inPortalMode = false;

    if (shouldSaveParams) {
      String newUrl = String(pSyncUrl.getValue());
      String newKey = String(pApiKey.getValue());
      newUrl.trim();
      newKey.trim();
      if (newUrl.length() > 8) cfg.syncUrl = newUrl;
      if (newKey.length() > 0) cfg.apiKey = newKey;
      saveConfig(cfg);
    }

    return connected;
  }

  /**
   * Call periodically in Core 0 loop: holding BOOT (GPIO 0) for 5s clears saved
   * Wi-Fi credentials and reboots straight into the `Lightbox-Setup` captive portal.
   */
  void checkResetButton() {
    if (digitalRead(RESET_BUTTON_PIN) == LOW) {
      if (pressStartMs == 0) {
        pressStartMs = millis();
      } else if (millis() - pressStartMs >= HOLD_RESET_MS) {
        Serial.println("[Lightbox] Resetting saved Wi-Fi credentials -> rebooting into Lightbox-Setup");
        WiFiManager wm;
        wm.resetSettings();
        delay(300);
        ESP.restart();
      }
    } else {
      pressStartMs = 0;
    }
  }

private:
  Preferences prefs;
  unsigned long pressStartMs = 0;
};
