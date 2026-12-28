#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <ESP32-HUB75-MatrixPanel-I2S-DMA.h>

#include "board_pins.h"
#include "config_model.h"
#include "shaders.h"
#include "audio_dsp.h"
#include "shtc3.h"
#include "pcf85063.h"
#include "qmi8658.h"
#include "ota_manager.h"
#include "wifi_portal.h"

#if __has_include("secrets.h")
  #include "secrets.h"
#else
  #include "secrets.example.h"
#endif

MatrixPanel_I2S_DMA* dma_display = nullptr;
AudioDsp audioDsp;
Shtc3Sensor shtc3;
Pcf85063Rtc hwRtc;
Qmi8658Imu imu;
LightboxOtaManager otaManager;
LightboxWiFiPortal wifiPortal;
RuntimeDeviceConfig runtimeCfg;
SemaphoreHandle_t stateMutex;

LightboxState gState;
AudioState gAudio = {};
uint16_t gAlbumArt565[64 * 64] = {0};
String gLoadedAlbumTrackId = "";

// Local double-tap quick-cycle state (automatically clears when web app applies a new config)
int gTapCycleIdx = 0; // 0 = follow cloud config; 1..6 = local quick presets
uint64_t gLastCloudUpdatedAt = 0;
String gToastText = "";
unsigned long gToastUntilMs = 0;
uint8_t gActiveRotation = 0;

void applyLocalTapPreset(LightboxState& st, int idx) {
  switch (idx) {
    case 1:
      st.power = true; st.mode = "art"; st.artPattern = "waves";
      st.palette[0] = {3, 37, 108}; st.palette[1] = {6, 182, 212}; st.palette[2] = {165, 243, 252};
      gToastText = "WAVES";
      break;
    case 2:
      st.power = true; st.mode = "art"; st.artPattern = "aurora";
      st.palette[0] = {15, 23, 42}; st.palette[1] = {16, 185, 129}; st.palette[2] = {168, 85, 247};
      gToastText = "AURORA";
      break;
    case 3:
      st.power = true; st.mode = "art"; st.artPattern = "fireplace";
      st.palette[0] = {41, 9, 2}; st.palette[1] = {220, 38, 38}; st.palette[2] = {251, 191, 36};
      gToastText = "FIRE";
      break;
    case 4:
      st.power = true; st.mode = "music"; st.musicStyle = "audio_waves";
      gToastText = "MUSIC";
      break;
    case 5:
      st.power = true; st.mode = "clock";
      gToastText = "CLOCK";
      break;
    case 6:
      st.power = true; st.mode = "mta";
      gToastText = "NYC MTA";
      break;
    default:
      gToastText = "WEB SYNC";
      break;
  }
  gToastUntilMs = millis() + 1100;
}

void fetchAlbumArtIfNeeded(const String& trackId) {
  if (trackId.length() == 0 || trackId == gLoadedAlbumTrackId) return;
  if (WiFi.status() != WL_CONNECTED) return;

  String artUrl = runtimeCfg.syncUrl;
  int apiIdx = artUrl.indexOf("/api/");
  int qIdx = artUrl.indexOf('?');
  if (apiIdx >= 0) {
    String query = (qIdx >= 0) ? artUrl.substring(qIdx) : String("");
    artUrl = artUrl.substring(0, apiIdx) + "/api/albumArt" + query;
  } else {
    artUrl = "https://nikhil-lightbox.web.app/api/albumArt?deviceId=living-room-lightbox";
  }

  WiFiClientSecure client;
  client.setInsecure();
  HTTPClient http;
  http.setTimeout(8000);
  if (!http.begin(client, artUrl)) {
    Serial.printf("[Lightbox] AlbumArt begin() failed for %s\n", artUrl.c_str());
    return;
  }
  if (runtimeCfg.apiKey.length() > 0) {
    http.addHeader("x-device-key", runtimeCfg.apiKey);
  }

  int code = http.GET();
  if (code == 200) {
    WiFiClient* stream = http.getStreamPtr();
    uint8_t* tmpBuf = reinterpret_cast<uint8_t*>(ps_malloc(64 * 64 * 2));
    if (!tmpBuf) tmpBuf = reinterpret_cast<uint8_t*>(malloc(64 * 64 * 2));
    size_t want = 64 * 64 * 2;
    size_t got = 0;
    unsigned long startMs = millis();

    if (tmpBuf) {
      while (got < want && millis() - startMs < 7000) {
        int n = stream->read(tmpBuf + got, want - got);
        if (n > 0) {
          got += static_cast<size_t>(n);
        } else if (!stream->connected() && stream->available() <= 0) {
          break;
        } else {
          delay(5);
        }
      }

      if (got == want && xSemaphoreTake(stateMutex, portMAX_DELAY)) {
        memcpy(gAlbumArt565, tmpBuf, want);
        gState.hasAlbumArt = true;
        gLoadedAlbumTrackId = trackId;
        xSemaphoreGive(stateMutex);
        Serial.printf("[Lightbox] Loaded 64x64 album art (%u bytes) for %s\n",
                      static_cast<unsigned>(got), trackId.c_str());
      } else {
        Serial.printf("[Lightbox] AlbumArt incomplete (%u/%u bytes)\n",
                      static_cast<unsigned>(got), static_cast<unsigned>(want));
      }
      free(tmpBuf);
    }
  } else {
    Serial.printf("[Lightbox] AlbumArt HTTP %d (%s)\n", code, artUrl.c_str());
  }
  http.end();
  client.stop();
}

void syncFromFirebase() {
  if (WiFi.status() != WL_CONNECTED) return;
  if (runtimeCfg.syncUrl.length() < 10) return;

  String reqUrl = runtimeCfg.syncUrl;
  reqUrl += (reqUrl.indexOf('?') >= 0) ? "&fw=" : "?fw=";
  reqUrl += LIGHTBOX_FW_VERSION;
  reqUrl += "&ip=" + WiFi.localIP().toString();
  if (hwRtc.isReady()) {
    reqUrl += hwRtc.isSynced() ? "&rtc=1" : "&rtc=0";
  }
  if (imu.isReady()) {
    reqUrl += "&rot=" + String(gActiveRotation * 90);
    reqUrl += "&imu=" + String(imu.ax(), 2) + "," + String(imu.ay(), 2) + "," + String(imu.az(), 2);
  }
  if (otaManager.lastError.length() > 0) {
    String errClean = otaManager.lastError;
    errClean.replace(" ", "_");
    reqUrl += "&otaErr=" + errClean;
  }
  if (xSemaphoreTake(stateMutex, 10)) {
    if (gState.hasIndoorTemp) {
      reqUrl += "&temp=" + String(gState.indoorTempF, 1);
      reqUrl += "&hum=" + String(gState.indoorHumidity, 0);
    }
    xSemaphoreGive(stateMutex);
  }

  WiFiClientSecure client;
  client.setInsecure(); // Skip root CA bundle maintenance for Firebase Hosting TLS

  HTTPClient http;
  http.setTimeout(5000);
  if (!http.begin(client, reqUrl)) {
    Serial.println("[Lightbox] Sync begin() failed");
    return;
  }
  if (runtimeCfg.apiKey.length() > 0) {
    http.addHeader("x-device-key", runtimeCfg.apiKey);
  }

  int code = http.GET();
  if (code == 200) {
    JsonDocument doc;
    DeserializationError err = deserializeJson(doc, http.getString());
    if (!err && xSemaphoreTake(stateMutex, portMAX_DELAY)) {
      JsonObject cfg = doc["config"];
      if (!cfg.isNull()) {
        uint64_t cloudUpdatedAt = cfg["updatedAt"] | 0ULL;
        if (cloudUpdatedAt != 0 && cloudUpdatedAt != gLastCloudUpdatedAt) {
          gLastCloudUpdatedAt = cloudUpdatedAt;
          gTapCycleIdx = 0; // Fresh Apply from web app clears local double-tap override
        }

        // Always update hardware/sensor & non-scene settings
        gState.brightness = cfg["brightness"] | 68;
        gState.speed = cfg["speed"] | 1.0f;
        gState.scale = cfg["scale"] | 1.0f;
        gState.clockStyle = String((const char*)(cfg["clockStyle"] | "minimal_wave"));
        gState.clock24h = cfg["clock24h"] | false;
        gState.showIndoorTemp = cfg["showIndoorTemp"] | true;
        gState.audioSensitivity = cfg["audioSensitivity"] | 1.15f;
        gState.useAlbumPalette = cfg["useAlbumPalette"] | true;
        gState.rotationMode = String((const char*)(cfg["rotationMode"] | "0"));
        gState.tapToCycle = cfg["tapToCycle"] | true;
        JsonObject sched = cfg["schedule"];
        if (!sched.isNull() && !sched["autoMusicOnSpotify"].isNull()) {
          gState.autoMusicOnSpotify = sched["autoMusicOnSpotify"] | true;
        } else {
          gState.autoMusicOnSpotify = cfg["autoMusicOnSpotify"] | true;
        }

        JsonObject mtaCfg = cfg["mta"];
        if (!mtaCfg.isNull() && !mtaCfg["stationName"].isNull()) {
          gState.mtaStationName = String((const char*)(mtaCfg["stationName"] | "NYC MTA"));
        }

        JsonObject txt = cfg["text"];
        if (!txt.isNull()) {
          gState.textMessage = String((const char*)(txt["message"] | "WELCOME HOME"));
          gState.textScrolling = txt["scrolling"] | true;
          gState.textScrollSpeed = txt["scrollSpeed"] | 30;
          gState.textFont = String((const char*)(txt["font"] | "pixel_5x7"));
          gState.textSize = txt["size"] | 2;
          gState.textColorMode = String((const char*)(txt["colorMode"] | "palette"));
          gState.textColor = parseHexRgb(txt["color"] | "#fbbf24", gState.textColor);
          gState.textBackdrop = String((const char*)(txt["backdrop"] | "waves"));
        }

        // Only overwrite active mode/pattern/palette when NOT locally overridden by double-tap
        if (gTapCycleIdx == 0) {
          gState.power = cfg["power"] | gState.power;
          gState.mode = String((const char*)(cfg["mode"] | "art"));
          gState.artPattern = String((const char*)(cfg["artPattern"] | "waves"));
          gState.musicStyle = String((const char*)(cfg["musicStyle"] | "audio_waves"));

          JsonArray pal = cfg["palette"];
          if (pal.size() == 3) {
            gState.palette[0] = parseHexRgb(pal[0], gState.palette[0]);
            gState.palette[1] = parseHexRgb(pal[1], gState.palette[1]);
            gState.palette[2] = parseHexRgb(pal[2], gState.palette[2]);
          }
        }
      }

      JsonObject sp = doc["spotify"];
      if (!sp.isNull()) {
        gState.spotifyPlaying = sp["isPlaying"] | false;
        String nextTrackId = String((const char*)(sp["trackId"] | ""));
        String nextTitle = String((const char*)(sp["title"] | ""));
        String nextArtist = String((const char*)(sp["artist"] | ""));
        if (nextTrackId.length() > 0) {
          gState.spotifyTrackId = nextTrackId;
        }
        if (nextTitle.length() > 0) {
          gState.spotifyTitle = nextTitle;
          gState.spotifyArtist = nextArtist;
        }
        JsonArray spPal = sp["palette"];
        if (spPal.size() == 3) {
          gState.spotifyPalette[0] = parseHexRgb(spPal[0], gState.palette[0]);
          gState.spotifyPalette[1] = parseHexRgb(spPal[1], gState.palette[1]);
          gState.spotifyPalette[2] = parseHexRgb(spPal[2], gState.palette[2]);
          gState.hasSpotifyPalette = true;
        }
      } else {
        gState.spotifyPlaying = false;
      }

      JsonObject wx = doc["weather"];
      if (!wx.isNull() && !wx["tempF"].isNull()) {
        gState.outdoorTempF = wx["tempF"] | 0;
        gState.outdoorLabel = String((const char*)(wx["label"] | "BROOKLYN"));
        gState.hasOutdoorWeather = true;
      }

      JsonObject ota = doc["ota"];
      if (!ota.isNull() && !ota["version"].isNull() && !ota["url"].isNull()) {
        gState.pendingOtaVersion = String((const char*)(ota["version"] | ""));
        gState.pendingOtaUrl = String((const char*)(ota["url"] | ""));
        gState.pendingOtaSha256 = String((const char*)(ota["sha256"] | ""));
      } else {
        gState.pendingOtaVersion = "";
        gState.pendingOtaUrl = "";
        gState.pendingOtaSha256 = "";
      }

      JsonArray mta = doc["mta"];
      gState.mtaCount = min<int>(4, mta.size());
      for (int i = 0; i < gState.mtaCount; i++) {
        strncpy(gState.mtaRows[i].route, mta[i]["r"] | "?", 3);
        gState.mtaRows[i].route[3] = '\0';
        strncpy(gState.mtaRows[i].dest, mta[i]["d"] | "", 11);
        gState.mtaRows[i].dest[11] = '\0';
        gState.mtaRows[i].minutes = mta[i]["m"] | 0;
        gState.mtaRows[i].color = parseHexRgb(mta[i]["c"] | "#FCCC0A");
        gState.mtaRows[i].textColor = parseHexRgb(mta[i]["tc"] | "#000000");
      }
      xSemaphoreGive(stateMutex);
      Serial.printf("[Lightbox] Sync OK (200) | fw=%s mode=%s br=%u rms=%.4f sp=%d temp=%.1fF\n",
                    LIGHTBOX_FW_VERSION, gState.mode.c_str(), gState.brightness,
                    gAudio.rms, gState.spotifyPlaying ? 1 : 0, gState.indoorTempF);
    } else if (err) {
      Serial.printf("[Lightbox] JSON parse error: %s\n", err.c_str());
    }
  } else {
    Serial.printf("[Lightbox] Sync HTTP error: %d (%s)\n", code, http.errorToString(code).c_str());
  }
  http.end();
  client.stop();
}

// Core 0 Task: Wi-Fi, Firebase Cloud Sync, SHTC3 Temp, PCF85063 RTC, QMI8658 IMU, and Audio FFT
void networkAndAudioTask(void*) {
  unsigned long lastSyncMs = 0;
  unsigned long lastReconnectMs = 0;
  unsigned long lastAudioLogMs = 0;
  unsigned long lastTempMs = 0;
  unsigned long lastRtcSyncMs = 0;
  AudioState localAudio = {};
  for (;;) {
    otaManager.handleLan();
    if (otaManager.inProgress) {
      vTaskDelay(10);
      continue;
    }

    wifiPortal.checkResetButton();

    float sens = 1.15f;
    bool logAudio = false;
    bool tapEnabled = true;
    String rotMode = "0";
    if (xSemaphoreTake(stateMutex, 5)) {
      sens = gState.audioSensitivity;
      logAudio = (gState.mode == "music" || gState.mode == "smart_auto");
      tapEnabled = gState.tapToCycle;
      rotMode = gState.rotationMode;
      xSemaphoreGive(stateMutex);
    }

    // Poll QMI8658 IMU (auto-orientation + double-tap quick preset cycle)
    if (imu.isReady()) {
      bool doubleTapped = imu.poll(tapEnabled);
      if (rotMode == "auto") {
        gActiveRotation = imu.detectedRotation();
      } else if (rotMode == "90") {
        gActiveRotation = 1;
      } else if (rotMode == "180") {
        gActiveRotation = 2;
      } else if (rotMode == "270") {
        gActiveRotation = 3;
      } else {
        gActiveRotation = 0;
      }

      if (doubleTapped && xSemaphoreTake(stateMutex, 10)) {
        gTapCycleIdx = (gTapCycleIdx + 1) % 7;
        applyLocalTapPreset(gState, gTapCycleIdx);
        xSemaphoreGive(stateMutex);
      }
    } else {
      if (rotMode == "90") gActiveRotation = 1;
      else if (rotMode == "180") gActiveRotation = 2;
      else if (rotMode == "270") gActiveRotation = 3;
      else gActiveRotation = 0;
    }

    // Sync PCF85063 hardware RTC once NTP time arrives (and refresh every 6 hours)
    if (hwRtc.isReady() && (lastRtcSyncMs == 0 || millis() - lastRtcSyncMs >= 21600000UL)) {
      if (time(nullptr) >= 1700000000L) {
        if (hwRtc.syncFromSystemClock()) {
          lastRtcSyncMs = millis();
        }
      }
    }

    audioDsp.sample(localAudio, sens);
    if (xSemaphoreTake(stateMutex, 5)) {
      gAudio = localAudio;
      xSemaphoreGive(stateMutex);
    }

    if (shtc3.isReady() && (lastTempMs == 0 || millis() - lastTempMs >= 10000)) {
      lastTempMs = millis();
      float tf = 0.0f, rh = 0.0f;
      if (shtc3.read(tf, rh) && xSemaphoreTake(stateMutex, 10)) {
        gState.indoorTempF = tf;
        gState.indoorHumidity = rh;
        gState.hasIndoorTemp = true;
        xSemaphoreGive(stateMutex);
      }
    }

    if (logAudio && millis() - lastAudioLogMs >= 3000) {
      lastAudioLogMs = millis();
      Serial.printf("[Audio] rms=%.4f bass=%.2f mid=%.2f treb=%.2f beat=%.2f\n",
                    localAudio.rms, localAudio.bass, localAudio.mid, localAudio.treble, localAudio.beatDecay);
    }

    if (WiFi.status() == WL_CONNECTED) {
      otaManager.beginLanOta(dma_display, runtimeCfg.apiKey, "lightbox");
      if (millis() - lastSyncMs >= 2500) {
        lastSyncMs = millis();
        syncFromFirebase();

        // Check for requested Cloud Pull OTA AFTER syncFromFirebase()'s TLS client is freed
        String otaVer, otaUrl, otaSha;
        String trackToFetch;
        bool shouldFetchArt = false;
        if (xSemaphoreTake(stateMutex, 10)) {
          otaVer = gState.pendingOtaVersion;
          otaUrl = gState.pendingOtaUrl;
          otaSha = gState.pendingOtaSha256;
          trackToFetch = gState.spotifyTrackId;
          shouldFetchArt = gState.spotifyPlaying && trackToFetch.length() > 0 && trackToFetch != gLoadedAlbumTrackId;
          xSemaphoreGive(stateMutex);
        }

        if (otaVer.length() > 0 && otaVer != LIGHTBOX_FW_VERSION && otaUrl.startsWith("https://")) {
          otaManager.performCloudOta(otaVer, otaUrl, otaSha);
        } else if (shouldFetchArt) {
          fetchAlbumArtIfNeeded(trackToFetch);
        }
      }
    } else if (millis() - lastReconnectMs >= 15000) {
      lastReconnectMs = millis();
      WiFi.reconnect();
    }
    vTaskDelay(5); // Yield smoothly to Core 0 Wi-Fi/TCP stack
  }
}

void setup() {
  Serial.begin(115200);
  delay(400);
  Serial.println("\n[Lightbox] Booting Waveshare ESP32-S3-N32R16...");
  stateMutex = xSemaphoreCreateMutex();

  // Initialize 64x64 HUB75 DMA Panel
  HUB75_I2S_CFG::i2s_pins pins = {
    HUB75_R1_PIN, HUB75_G1_PIN, HUB75_B1_PIN,
    HUB75_R2_PIN, HUB75_G2_PIN, HUB75_B2_PIN,
    HUB75_A_PIN, HUB75_B_PIN, HUB75_C_PIN, HUB75_D_PIN, HUB75_E_PIN,
    HUB75_LAT_PIN, HUB75_OE_PIN, HUB75_CLK_PIN
  };

  HUB75_I2S_CFG mxconfig(PANEL_RES_X, PANEL_RES_Y, PANEL_CHAIN, pins);
  mxconfig.double_buff = true;
  mxconfig.clkphase = false;

  dma_display = new MatrixPanel_I2S_DMA(mxconfig);
  if (!dma_display->begin()) {
    Serial.println("[Lightbox] ERROR: HUB75 DMA begin() failed!");
  } else {
    Serial.println("[Lightbox] HUB75 64x64 DMA initialized!");
  }
  dma_display->setBrightness8(110);

  // Immediate boot splash (both buffers) so panel lights up within 0.5s of power-on
  LightboxShaders::renderWaves(dma_display, gState, 0.0f);
  // Brief crisp toast pill on double-tap mode switch
  if (gToastText.length() > 0 && millis() < gToastUntilMs) {
    int tw = gToastText.length() * 4 - 1;
    int bw = tw + 6;
    int bx = max(1, (64 - bw) / 2);
    dma_display->fillRect(bx, 53, bw, 9, dma_display->color565(12, 16, 26));
    dma_display->drawRect(bx, 53, bw, 9, dma_display->color565(251, 191, 36));
    LightboxShaders::drawText3x5(dma_display, gToastText.c_str(), bx + 3, 55, {255, 255, 255});
  }

  dma_display->flipDMABuffer();
  LightboxShaders::renderWaves(dma_display, gState, 0.2f);
  // Brief crisp toast pill on double-tap mode switch
  if (gToastText.length() > 0 && millis() < gToastUntilMs) {
    int tw = gToastText.length() * 4 - 1;
    int bw = tw + 6;
    int bx = max(1, (64 - bw) / 2);
    dma_display->fillRect(bx, 53, bw, 9, dma_display->color565(12, 16, 26));
    dma_display->drawRect(bx, 53, bw, 9, dma_display->color565(251, 191, 36));
    LightboxShaders::drawText3x5(dma_display, gToastText.c_str(), bx + 3, 55, {255, 255, 255});
  }

  dma_display->flipDMABuffer();

  Serial.println("[Lightbox] Initializing I2S audio & I2C sensors...");
  audioDsp.begin();
  shtc3.begin();
  hwRtc.begin();
  imu.begin();

  // Load saved NVS config (sync URL, API key, timezone) & seed system clock from PCF85063 immediately
  Serial.println("[Lightbox] Starting Wi-Fi / Captive Portal...");
  wifiPortal.loadConfig(runtimeCfg, DEVICE_SYNC_URL, DEVICE_API_KEY, POSIX_TZ);
  hwRtc.restoreSystemClock(runtimeCfg.posixTz.c_str());
  wifiPortal.begin(runtimeCfg, WIFI_SSID, WIFI_PASSWORD, []() {
    Serial.println("[Lightbox] Entered Captive Portal: Lightbox-Setup (192.168.4.1)");
    if (dma_display) {
      LightboxShaders::renderSetupPortal(dma_display);
      // Brief crisp toast pill on double-tap mode switch
  if (gToastText.length() > 0 && millis() < gToastUntilMs) {
    int tw = gToastText.length() * 4 - 1;
    int bw = tw + 6;
    int bx = max(1, (64 - bw) / 2);
    dma_display->fillRect(bx, 53, bw, 9, dma_display->color565(12, 16, 26));
    dma_display->drawRect(bx, 53, bw, 9, dma_display->color565(251, 191, 36));
    LightboxShaders::drawText3x5(dma_display, gToastText.c_str(), bx + 3, 55, {255, 255, 255});
  }

  dma_display->flipDMABuffer();
      LightboxShaders::renderSetupPortal(dma_display);
      // Brief crisp toast pill on double-tap mode switch
  if (gToastText.length() > 0 && millis() < gToastUntilMs) {
    int tw = gToastText.length() * 4 - 1;
    int bw = tw + 6;
    int bx = max(1, (64 - bw) / 2);
    dma_display->fillRect(bx, 53, bw, 9, dma_display->color565(12, 16, 26));
    dma_display->drawRect(bx, 53, bw, 9, dma_display->color565(251, 191, 36));
    LightboxShaders::drawText3x5(dma_display, gToastText.c_str(), bx + 3, 55, {255, 255, 255});
  }

  dma_display->flipDMABuffer();
    }
  });

  Serial.printf("[Lightbox] Wi-Fi done (status=%d, IP=%s, fw=%s). Launching 60 FPS loop!\n",
                WiFi.status(), WiFi.localIP().toString().c_str(), LIGHTBOX_FW_VERSION);
  if (WiFi.status() == WL_CONNECTED) {
    WiFi.setSleep(false); // Prevent Wi-Fi modem sleep jitter during OTA & TLS sync
    otaManager.beginLanOta(dma_display, runtimeCfg.apiKey, "lightbox");
  }
  configTzTime(runtimeCfg.posixTz.c_str(), "pool.ntp.org", "time.nist.gov");

  xTaskCreatePinnedToCore(networkAndAudioTask, "NetAudio", 16384, nullptr, 1, nullptr, 0);
}

// Core 1 Loop: Dedicated 60 FPS DMA HUB75 Render Loop
void loop() {
  if (otaManager.inProgress) {
    delay(50);
    return;
  }

  LightboxState st;
  AudioState au;
  if (xSemaphoreTake(stateMutex, 10)) {
    st = gState;
    au = gAudio;
    xSemaphoreGive(stateMutex);
  }

  if (!st.power) {
    dma_display->clearScreen();
    // Brief crisp toast pill on double-tap mode switch
  if (gToastText.length() > 0 && millis() < gToastUntilMs) {
    int tw = gToastText.length() * 4 - 1;
    int bw = tw + 6;
    int bx = max(1, (64 - bw) / 2);
    dma_display->fillRect(bx, 53, bw, 9, dma_display->color565(12, 16, 26));
    dma_display->drawRect(bx, 53, bw, 9, dma_display->color565(251, 191, 36));
    LightboxShaders::drawText3x5(dma_display, gToastText.c_str(), bx + 3, 55, {255, 255, 255});
  }

  dma_display->flipDMABuffer();
    delay(40);
    return;
  }

  // Apply active display rotation (auto from QMI8658 IMU or manual 0/90/180/270)
  dma_display->setRotation(gActiveRotation);

  // Enforce safe hardware brightness cap for 5V/5A USB-C PSU
  uint8_t hwBrightness = map(constrain(st.brightness, 5, 100), 5, 100, 12, MAX_SAFE_BRIGHTNESS);
  dma_display->setBrightness8(hwBrightness);

  String activeMode = st.mode;
  if (st.autoMusicOnSpotify && st.spotifyPlaying) {
    activeMode = "music";
  } else if (activeMode == "smart_auto") {
    activeMode = "art";
  }

  float t = (millis() / 1000.0f) * st.speed;

  if (activeMode == "music") {
    if (st.useAlbumPalette && st.spotifyPlaying && st.hasSpotifyPalette) {
      st.palette[0] = st.spotifyPalette[0];
      st.palette[1] = st.spotifyPalette[1];
      st.palette[2] = st.spotifyPalette[2];
    }
    if (st.musicStyle == "spectrum") {
      LightboxShaders::renderAudioSpectrum(dma_display, st, au);
    } else if (st.musicStyle == "radial") {
      LightboxShaders::renderRadialPulse(dma_display, st, au, t);
    } else if (st.musicStyle == "beat_aurora") {
      LightboxShaders::renderBeatAurora(dma_display, st, au, t);
    } else if (st.musicStyle == "album_eq") {
      LightboxShaders::renderAlbumEq(dma_display, st, au, t, gAlbumArt565);
    } else {
      LightboxShaders::renderAudioWaves(dma_display, st, au, t);
    }
  } else if (activeMode == "clock") {
    LightboxShaders::renderClock(dma_display, st, t);
  } else if (activeMode == "mta") {
    LightboxShaders::renderMta(dma_display, st, t);
  } else if (activeMode == "text") {
    LightboxShaders::renderText(dma_display, st, t);
  } else {
    if (st.artPattern == "aurora") {
      LightboxShaders::renderAurora(dma_display, st, t);
    } else if (st.artPattern == "plasma") {
      LightboxShaders::renderPlasma(dma_display, st, t);
    } else if (st.artPattern == "lava") {
      LightboxShaders::renderLava(dma_display, st, t);
    } else if (st.artPattern == "fireplace") {
      LightboxShaders::renderFireplace(dma_display, st, t);
    } else if (st.artPattern == "gradient") {
      LightboxShaders::renderGradient(dma_display, st, t);
    } else if (st.artPattern == "mosaic") {
      LightboxShaders::renderMosaic(dma_display, st, t);
    } else {
      LightboxShaders::renderWaves(dma_display, st, t);
    }
  }

  // Brief crisp toast pill on double-tap mode switch
  if (gToastText.length() > 0 && millis() < gToastUntilMs) {
    int tw = gToastText.length() * 4 - 1;
    int bw = tw + 6;
    int bx = max(1, (64 - bw) / 2);
    dma_display->fillRect(bx, 53, bw, 9, dma_display->color565(12, 16, 26));
    dma_display->drawRect(bx, 53, bw, 9, dma_display->color565(251, 191, 36));
    LightboxShaders::drawText3x5(dma_display, gToastText.c_str(), bx + 3, 55, {255, 255, 255});
  }

  dma_display->flipDMABuffer();
  delay(16); // ~60 FPS
}
