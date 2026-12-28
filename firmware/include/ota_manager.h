#pragma once
#include <Arduino.h>
#include <ArduinoOTA.h>
#include <ESPmDNS.h>
#include <HTTPClient.h>
#include <Update.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <ESP32-HUB75-MatrixPanel-I2S-DMA.h>
#include "shaders.h"

/**
 * Hybrid OTA Manager for Lightbox (Waveshare ESP32-S3-N32R16, dual 6.5MB OTA slots):
 *  1) LAN Push OTA via ArduinoOTA (`lightbox.local`, authenticated with Device API Key)
 *     for rapid ~10s local wireless flashing from PlatformIO.
 *  2) Cloud Pull OTA over HTTPS (Firebase Hosting `/firmware/latest.bin`) triggered
 *     from `/api/deviceSync`, with streaming SHA-256 verification before activating
 *     the new partition.
 *
 * Always pauses Core 1 animation (`inProgress = true`) while writing OPI flash and
 * renders a clean progress screen directly onto the 64x64 HUB75 matrix.
 */
class LightboxOtaManager {
public:
  volatile bool inProgress = false;
  String lastError = "";

  void beginLanOta(MatrixPanel_I2S_DMA* dma, const String& password, const char* hostname = "lightbox") {
    dma_ = dma;
    if (lanStarted_) return;

    ArduinoOTA.setHostname(hostname);
    if (password.length() > 0) {
      ArduinoOTA.setPassword(password.c_str());
    }

    ArduinoOTA.onStart([this]() {
      inProgress = true;
      lastPct_ = -1;
      delay(30); // Let Core 1 finish its current frame cleanly
      drawScreen("LAN OTA", "FLASHING", 0);
      Serial.println("[OTA] LAN ArduinoOTA started");
    });

    ArduinoOTA.onProgress([this](unsigned int progress, unsigned int total) {
      if (total == 0) return;
      int pct = static_cast<int>((progress * 100U) / total);
      if (pct >= lastPct_ + 5 || pct == 100) {
        lastPct_ = pct;
        drawScreen("LAN OTA", "FLASHING", pct);
      }
    });

    ArduinoOTA.onEnd([this]() {
      drawScreen("LAN OTA", "REBOOTING", 100);
      Serial.println("[OTA] LAN ArduinoOTA complete — rebooting!");
      delay(500);
    });

    ArduinoOTA.onError([this](ota_error_t error) {
      Serial.printf("[OTA] LAN ArduinoOTA error[%u]\n", static_cast<unsigned>(error));
      drawScreen("OTA ERR", "RETRYING", 0);
      delay(1200);
      inProgress = false;
    });

    ArduinoOTA.begin();
    lanStarted_ = true;
    Serial.printf("[OTA] LAN ArduinoOTA ready at %s.local (%s)\n",
                  hostname, WiFi.localIP().toString().c_str());
  }

  void handleLan() {
    if (lanStarted_ && WiFi.status() == WL_CONNECTED) {
      ArduinoOTA.handle();
    }
  }

  /**
   * Streams a firmware binary over HTTPS into the inactive OTA partition.
   * Call ONLY when no other WiFiClientSecure session is open (saves ~40KB TLS SRAM).
   */
  bool performCloudOta(
    const String& targetVersion,
    const String& binUrl,
    const String& expectedSha256
  ) {
    if (inProgress) return false;
    if (binUrl.length() < 12 || !binUrl.startsWith("https://")) return false;
    if (targetVersion == lastFailedVersion_) return false;

    Serial.printf("[OTA] Starting Cloud OTA -> v%s from %s\n",
                  targetVersion.c_str(), binUrl.c_str());

    inProgress = true;
    lastPct_ = -1;
    delay(35); // Allow Core 1 to park cleanly
    drawScreen("CLOUD OTA", targetVersion.c_str(), 0);

    WiFiClientSecure client;
    client.setInsecure();

    HTTPClient http;
    http.useHTTP10(true); // Guarantees raw unchunked binary stream + clean EOF
    http.setTimeout(15000);
    http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
    http.addHeader("Accept-Encoding", "identity");
    if (!http.begin(client, binUrl)) {
      Serial.println("[OTA] Cloud OTA begin() failed");
      failCloud(targetVersion, "CONN ERR", "begin_failed");
      return false;
    }

    int code = http.GET();
    int contentLen = http.getSize();
    if (code != 200 || (contentLen >= 0 && contentLen < 100000)) {
      Serial.printf("[OTA] Cloud OTA bad response: HTTP %d, len=%d\n", code, contentLen);
      http.end();
      client.stop();
      failCloud(targetVersion, "BAD FILE", "http=" + String(code) + "_len=" + String(contentLen));
      return false;
    }

    size_t updateSize = (contentLen > 0) ? static_cast<size_t>(contentLen) : UPDATE_SIZE_UNKNOWN;
    if (!Update.begin(updateSize, U_FLASH)) {
      Serial.printf("[OTA] Update.begin(%d) failed: %s\n", contentLen, Update.errorString());
      http.end();
      client.stop();
      failCloud(targetVersion, "NO SPACE", String("begin_") + Update.errorString());
      return false;
    }

    // arduino-esp32 4.0 requires setSHA256() AFTER Update.begin()
    if (expectedSha256.length() == 64) {
      if (!Update.setSHA256(expectedSha256.c_str())) {
        Serial.println("[OTA] Failed to set expected SHA-256");
      }
    }

    WiFiClient* stream = http.getStreamPtr();
    constexpr size_t BUF_SZ = 4096;
    uint8_t* buf = reinterpret_cast<uint8_t*>(ps_malloc(BUF_SZ));
    if (!buf) buf = reinterpret_cast<uint8_t*>(malloc(BUF_SZ));
    if (!buf) {
      Update.abort();
      http.end();
      client.stop();
      failCloud(targetVersion, "NO MEM", "malloc_failed");
      return false;
    }
    size_t written = 0;
    bool knownTotal = (contentLen > 0);
    size_t total = knownTotal ? static_cast<size_t>(contentLen) : 0;
    unsigned long lastDataMs = millis();

    while ((!knownTotal || written < total) && millis() - lastDataMs < 20000) {
      size_t toRead = knownTotal ? min<size_t>(BUF_SZ, total - written) : BUF_SZ;
      int n = stream->read(buf, toRead);
      if (n > 0) {
        lastDataMs = millis();
        size_t w = Update.write(buf, static_cast<size_t>(n));
        if (w != static_cast<size_t>(n)) {
          Serial.printf("[OTA] Flash write short (%u/%d): %s\n",
                        static_cast<unsigned>(w), n, Update.errorString());
          free(buf);
          Update.abort();
          http.end();
          client.stop();
          failCloud(targetVersion, "WRITE ERR", String("write_") + Update.errorString());
          return false;
        }
        written += w;
        int pct = knownTotal
          ? static_cast<int>((written * 100U) / total)
          : min(95, static_cast<int>((written * 100U) / 1400000U));
        if (pct >= lastPct_ + 5 || pct == 100) {
          lastPct_ = pct;
          drawScreen("CLOUD OTA", targetVersion.c_str(), pct);
        }
        vTaskDelay(1); // Keep LwIP/Wi-Fi task fed smoothly during 1.3MB TLS stream
      } else if (!stream->connected() && stream->available() <= 0) {
        break;
      } else {
        delay(2);
      }
    }

    free(buf);
    http.end();
    client.stop();

    if ((knownTotal && written != total) || (!knownTotal && written < 100000)) {
      Serial.printf("[OTA] Download incomplete (%u/%u)\n",
                    static_cast<unsigned>(written), static_cast<unsigned>(total));
      Update.abort();
      failCloud(targetVersion, "NET DROP", "got=" + String(written) + "/" + String(total));
      return false;
    }

    if (!Update.end(true)) {
      Serial.printf("[OTA] Update.end (or SHA-256 verify) failed: %s\n", Update.errorString());
      failCloud(targetVersion, "VERIFY ERR", String("end_") + Update.errorString());
      return false;
    }

    lastError = "";
    Serial.printf("[OTA] Cloud OTA v%s complete! Rebooting...\n", targetVersion.c_str());
    drawScreen("UPDATED!", "REBOOTING", 100);
    delay(700);
    ESP.restart();
    return true;
  }

private:
  void drawScreen(const char* title, const char* subtitle, int pct) {
    if (!dma_) return;
    LightboxShaders::renderOtaProgress(dma_, title, subtitle, pct);
    dma_->flipDMABuffer();
    LightboxShaders::renderOtaProgress(dma_, title, subtitle, pct);
    dma_->flipDMABuffer();
  }

  void failCloud(const String& ver, const char* reason, const String& detail = "") {
    lastFailedVersion_ = ver;
    lastError = String(reason) + (detail.length() > 0 ? ":" + detail : "");
    drawScreen("OTA FAIL", reason, 0);
    delay(4000);
    inProgress = false;
  }

  MatrixPanel_I2S_DMA* dma_ = nullptr;
  bool lanStarted_ = false;
  int lastPct_ = -1;
  String lastFailedVersion_ = "";
};
