#pragma once
#include <Arduino.h>

#ifndef LIGHTBOX_FW_VERSION
  #define LIGHTBOX_FW_VERSION "1.2.3"
#endif

struct Rgb8 {
  uint8_t r;
  uint8_t g;
  uint8_t b;
};

struct MtaRow {
  char route[4];
  char dest[12];
  int minutes;
  Rgb8 color;
  Rgb8 textColor;
};

struct AudioState {
  float bands[16];
  float bass;
  float mid;
  float treble;
  float energy;
  float beatDecay;
  float rms;
};

struct LightboxState {
  bool power = true;
  String mode = "art";            // smart_auto | art | music | clock | mta
  String artPattern = "waves";    // waves | aurora | plasma | lava | fireplace | rain | gradient | mosaic
  String musicStyle = "audio_waves"; // audio_waves | spectrum | radial | album_eq | beat_aurora
  String clockStyle = "minimal_wave";
  bool clock24h = false;
  bool showIndoorTemp = true;     // Controls outdoor weather & location bar on Clock
  bool hasIndoorTemp = false;
  float indoorTempF = 70.0f;
  float indoorHumidity = 45.0f;

  // Live outdoor weather synced from Firebase Functions (Open-Meteo)
  bool hasOutdoorWeather = false;
  int outdoorTempF = 0;
  String outdoorLabel = "BROOKLYN";

  uint8_t brightness = 68;        // 5..100 (scaled safely to MAX_SAFE_BRIGHTNESS)
  float speed = 1.0f;
  float scale = 1.0f;
  float audioSensitivity = 1.15f;
  bool useAlbumPalette = true;
  bool autoMusicOnSpotify = true;

  Rgb8 palette[3] = {
    {3, 37, 108},
    {6, 182, 212},
    {165, 243, 252}
  };

  // Live Spotify playback synced from Firebase Functions
  bool spotifyPlaying = false;
  String spotifyTrackId = "";
  String spotifyTitle = "";
  String spotifyArtist = "";
  bool hasAlbumArt = false;
  bool hasSpotifyPalette = false;
  Rgb8 spotifyPalette[3] = {
    {3, 37, 108},
    {6, 182, 212},
    {165, 243, 252}
  };

  // Custom static/scrolling text sign synced from Firebase PWA
  String textMessage = "WELCOME HOME";
  bool textScrolling = true;
  uint8_t textScrollSpeed = 30;
  String textFont = "pixel_5x7";     // pixel_5x7 | compact_3x5 | bold_block | retro_serif
  uint8_t textSize = 2;              // 1 | 2 | 3
  String textColorMode = "palette";  // solid | palette | rainbow
  Rgb8 textColor = {251, 191, 36};
  String textBackdrop = "waves";     // obsidian | waves | aurora | gradient

  // Live NYC MTA arrivals synced from Firebase Functions
  String mtaStationName = "NYC MTA";
  int mtaCount = 0;
  MtaRow mtaRows[4];

  // Hardware sensor preferences (QMI8658 IMU + PCF85063 RTC)
  String rotationMode = "0";      // "auto" | "0" | "90" | "180" | "270"
  bool tapToCycle = true;

  // Pending Cloud Pull OTA request (delivered via /api/deviceSync)
  String pendingOtaVersion = "";
  String pendingOtaUrl = "";
  String pendingOtaSha256 = "";
};

inline Rgb8 parseHexRgb(const char* hex, Rgb8 fallback = {6, 182, 212}) {
  if (!hex || strlen(hex) < 6) return fallback;
  const char* p = (hex[0] == '#') ? hex + 1 : hex;
  uint32_t v = strtoul(p, nullptr, 16);
  return {
    static_cast<uint8_t>((v >> 16) & 0xFF),
    static_cast<uint8_t>((v >> 8) & 0xFF),
    static_cast<uint8_t>(v & 0xFF)
  };
}

inline Rgb8 samplePalette3(const Rgb8 pal[3], float t) {
  t = constrain(t, 0.0f, 1.0f);
  const Rgb8& a = (t <= 0.5f) ? pal[0] : pal[1];
  const Rgb8& b = (t <= 0.5f) ? pal[1] : pal[2];
  float k = (t <= 0.5f) ? (t * 2.0f) : ((t - 0.5f) * 2.0f);
  return {
    static_cast<uint8_t>(a.r + (b.r - a.r) * k),
    static_cast<uint8_t>(a.g + (b.g - a.g) * k),
    static_cast<uint8_t>(a.b + (b.b - a.b) * k)
  };
}
