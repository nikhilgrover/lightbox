#pragma once
#include <ESP32-HUB75-MatrixPanel-I2S-DMA.h>
#include <time.h>
#include "config_model.h"

namespace LightboxShaders {

inline void renderWaves(MatrixPanel_I2S_DMA* dma, const LightboxState& st, float t) {
  float s = max(0.35f, st.scale);
  for (int y = 0; y < 64; y++) {
    float ny = y / 64.0f;
    float depth = 0.25f + 0.75f * (1.0f - ny * 0.55f);
    for (int x = 0; x < 64; x++) {
      float nx = (x / 64.0f) * 6.28318f * s;
      float w1 = sinf(nx * 1.2f + t * 1.1f) * 0.11f;
      float w2 = sinf(nx * 2.1f - t * 0.75f + 1.4f) * 0.065f;
      float w3 = cosf(nx * 0.7f + ny * 3.0f + t * 0.5f) * 0.05f;
      float waveY = ny + w1 + w2 + w3;
      float bands = sinf(waveY * 3.14159f * 3.8f - t * 0.4f) * 0.5f + 0.5f;
      float crest = bands * bands;
      Rgb8 c = samplePalette3(st.palette, min(1.0f, crest * 0.82f + (1.0f - ny) * 0.24f));
      dma->drawPixelRGB888(x, y, c.r * depth, c.g * depth, c.b * depth);
    }
  }
}

inline void renderAurora(MatrixPanel_I2S_DMA* dma, const LightboxState& st, float t) {
  float s = max(0.35f, st.scale);
  for (int y = 0; y < 64; y++) {
    float ny = y / 64.0f;
    for (int x = 0; x < 64; x++) {
      float nx = (x / 64.0f) * s;
      float curtain = sinf(nx * 5.2f + t * 0.7f + sinf(ny * 2.5f - t * 0.4f) * 1.3f) * 0.5f + 0.5f;
      float ribbon = sinf(nx * 9.0f - t * 1.1f + ny * 1.8f) * 0.5f + 0.5f;
      float d = (ny - 0.42f + curtain * 0.16f) * 2.8f;
      float env = expf(-(d * d));
      float intensity = (curtain * 0.65f + ribbon * 0.35f) * env;
      Rgb8 c = samplePalette3(st.palette, min(1.0f, 0.15f + intensity * 0.95f));
      float boost = 0.18f + intensity * 1.05f;
      dma->drawPixelRGB888(
        x, y,
        min(255.0f, c.r * boost),
        min(255.0f, c.g * boost),
        min(255.0f, c.b * boost)
      );
    }
  }
}

inline void renderPlasma(MatrixPanel_I2S_DMA* dma, const LightboxState& st, float t) {
  float s = max(0.35f, st.scale);
  for (int y = 0; y < 64; y++) {
    float v = (y / 16.0f) * s;
    for (int x = 0; x < 64; x++) {
      float u = (x / 16.0f) * s;
      float p = sinf(u + t) + sinf(v * 1.1f - t * 0.8f) + sinf((u + v) * 0.8f + t * 0.6f);
      float val = p * 0.166f + 0.5f;
      Rgb8 c = samplePalette3(st.palette, val);
      dma->drawPixelRGB888(x, y, c.r, c.g, c.b);
    }
  }
}

inline void renderLava(MatrixPanel_I2S_DMA* dma, const LightboxState& st, float t) {
  float s = max(0.45f, st.scale);
  float bx[4] = {
    32.0f + sinf(t * 0.6f) * 16.0f,
    32.0f + cosf(t * 0.5f + 1.2f) * 18.0f,
    32.0f + sinf(t * 0.8f + 2.5f) * 14.0f,
    32.0f + cosf(t * 0.4f + 4.0f) * 17.0f
  };
  float by[4] = {
    32.0f + cosf(t * 0.45f) * 18.0f,
    32.0f + sinf(t * 0.7f) * 16.0f,
    32.0f + cosf(t * 0.55f + 1.0f) * 20.0f,
    32.0f + sinf(t * 0.65f + 2.0f) * 14.0f
  };
  float br2[4] = {144.0f * s * s, 121.0f * s * s, 100.0f * s * s, 169.0f * s * s};

  for (int y = 0; y < 64; y++) {
    for (int x = 0; x < 64; x++) {
      float field = 0.0f;
      for (int i = 0; i < 4; i++) {
        float dx = x - bx[i];
        float dy = y - by[i];
        field += br2[i] / (dx * dx + dy * dy + 16.0f);
      }
      float v = min(1.0f, powf(field * 0.48f, 1.35f));
      Rgb8 c = samplePalette3(st.palette, v);
      float k = 0.25f + v * 0.85f;
      dma->drawPixelRGB888(x, y, min(255.0f, c.r * k), min(255.0f, c.g * k), min(255.0f, c.b * k));
    }
  }
}

inline void renderFireplace(MatrixPanel_I2S_DMA* dma, const LightboxState& st, float t) {
  static float heat[64 * 64] = {0};
  for (int x = 0; x < 64; x++) {
    float flick = 0.65f + 0.35f * sinf(t * 7.5f + x * 0.45f) * cosf(t * 4.2f - x * 0.23f)
      + ((esp_random() % 100) / 300.0f - 0.16f);
    heat[63 * 64 + x] = constrain(flick, 0.25f, 1.0f);
  }
  for (int y = 0; y < 63; y++) {
    for (int x = 0; x < 64; x++) {
      float l = heat[(y + 1) * 64 + ((x + 63) & 63)];
      float m = heat[(y + 1) * 64 + x];
      float r = heat[(y + 1) * 64 + ((x + 1) & 63)];
      float b = heat[min(63, y + 2) * 64 + x];
      float cool = 0.017f + (1.0f - y / 64.0f) * 0.014f;
      float next = max(0.0f, (l + m * 2.0f + r + b) * 0.2f - cool);
      heat[y * 64 + x] = next;
      Rgb8 c = samplePalette3(st.palette, next);
      float k = min(1.0f, next * 1.45f);
      dma->drawPixelRGB888(x, y, c.r * k, c.g * k, c.b * k);
    }
  }
}

inline void renderGradient(MatrixPanel_I2S_DMA* dma, const LightboxState& st, float t) {
  float breathe = 0.5f + 0.5f * sinf(t * 0.9f);
  float ca = cosf(t * 0.22f);
  float sa = sinf(t * 0.22f);
  for (int y = 0; y < 64; y++) {
    float ny = (y - 32.0f) / 32.0f;
    for (int x = 0; x < 64; x++) {
      float nx = (x - 32.0f) / 32.0f;
      float proj = (nx * ca + ny * sa) * 0.5f + 0.5f;
      float rad = 1.0f - min(1.0f, hypotf(nx, ny) * 0.85f);
      float v = constrain(proj * 0.72f + rad * (0.2f + breathe * 0.22f), 0.0f, 1.0f);
      Rgb8 c = samplePalette3(st.palette, v);
      dma->drawPixelRGB888(x, y, c.r, c.g, c.b);
    }
  }
}

inline void renderMosaic(MatrixPanel_I2S_DMA* dma, const LightboxState& st, float t) {
  int cell = max(4, static_cast<int>(roundf(8.0f / max(0.4f, st.scale))));
  for (int y = 0; y < 64; y++) {
    int cy = y / cell;
    for (int x = 0; x < 64; x++) {
      int cx = x / cell;
      bool edge = (x % cell == 0 || y % cell == 0);
      float wave = sinf(cx * 0.9f + cy * 0.7f + t * 1.1f) * 0.5f + 0.5f;
      Rgb8 c = samplePalette3(st.palette, wave);
      float k = edge ? 0.35f : 0.92f;
      dma->drawPixelRGB888(x, y, c.r * k, c.g * k, c.b * k);
    }
  }
}

inline void renderAudioSpectrum(MatrixPanel_I2S_DMA* dma, const LightboxState& st, const AudioState& audio) {
  static float peakHold[16] = {0};
  dma->fillScreenRGB888(st.palette[0].r / 5, st.palette[0].g / 5, st.palette[0].b / 5);

  for (int b = 0; b < 16; b++) {
    int barH = static_cast<int>(constrain(audio.bands[b], 0.0f, 1.0f) * 54.0f);
    if (barH >= peakHold[b]) peakHold[b] = barH;
    else peakHold[b] = max(0.0f, peakHold[b] - 0.38f);

    int x0 = b * 4;
    for (int h = 0; h < barH; h++) {
      Rgb8 c = samplePalette3(st.palette, 0.15f + (h / 54.0f) * 0.85f);
      int y = 62 - h;
      dma->drawFastHLine(x0, y, 3, dma->color565(c.r, c.g, c.b));
    }
    int py = max(2, static_cast<int>(62 - peakHold[b]));
    dma->drawFastHLine(x0, py, 3, dma->color565(255, 255, 255));
  }
}

inline void renderAudioWaves(MatrixPanel_I2S_DMA* dma, const LightboxState& st, const AudioState& audio, float t) {
  float s = max(0.35f, st.scale);
  for (int x = 0; x < 64; x++) {
    int bandIdx = min(15, (x * 16) / 64);
    float bandE = audio.bands[bandIdx];
    float nx = (x / 64.0f) * 6.28318f * s;
    float center = 34.0f - bandE * 18.0f
      - sinf(nx * 1.5f + t * 2.2f) * (4.0f + audio.bass * 9.0f)
      - cosf(nx * 3.0f - t * 1.6f) * (2.0f + audio.mid * 5.0f);

    for (int y = 0; y < 64; y++) {
      if (y > center) {
        float depth = min(1.0f, (y - center) / 30.0f);
        Rgb8 c = samplePalette3(st.palette, 0.85f - depth * 0.7f + audio.beatDecay * 0.15f);
        float k = 0.95f - depth * 0.45f;
        dma->drawPixelRGB888(x, y, c.r * k, c.g * k, c.b * k);
      } else {
        float dist = fabsf(y - center);
        float glow = expf(-dist * 0.22f) * (0.65f + audio.beatDecay * 0.55f);
        uint8_t r = min(255.0f, st.palette[0].r * 0.3f + st.palette[2].r * glow);
        uint8_t g = min(255.0f, st.palette[0].g * 0.3f + st.palette[2].g * glow);
        uint8_t b = min(255.0f, st.palette[0].b * 0.3f + st.palette[2].b * glow);
        dma->drawPixelRGB888(x, y, r, g, b);
      }
    }
  }
}

inline void renderRadialPulse(MatrixPanel_I2S_DMA* dma, const LightboxState& st, const AudioState& audio, float t) {
  float s = max(0.35f, st.scale);
  float pulse = 0.35f + audio.bass * 1.15f + audio.beatDecay * 0.55f;
  for (int y = 0; y < 64; y++) {
    float dy = (y - 31.5f) / 32.0f;
    for (int x = 0; x < 64; x++) {
      float dx = (x - 31.5f) / 32.0f;
      float r = hypotf(dx, dy);
      float ang = atan2f(dy, dx);
      int band = static_cast<int>(((ang + 3.14159f) / 6.28318f) * 16.0f) & 15;
      float bandBoost = audio.bands[band] * 0.28f;
      float ring = sinf((r * 13.0f * s) - t * (3.2f + audio.energy * 3.0f) - audio.bass * 4.0f) * 0.5f + 0.5f;
      float core = expf(-r * (2.6f - min(1.5f, audio.beatDecay * 1.1f)));
      float v = constrain(ring * (0.45f + bandBoost + audio.mid * 0.4f) + core * pulse * 0.65f, 0.0f, 1.0f);
      Rgb8 c = samplePalette3(st.palette, constrain(r * 0.75f + audio.treble * 0.25f, 0.0f, 1.0f));
      float k = 0.14f + v * 0.96f;
      dma->drawPixelRGB888(x, y, min(255.0f, c.r * k), min(255.0f, c.g * k), min(255.0f, c.b * k));
    }
  }
}

inline void renderBeatAurora(MatrixPanel_I2S_DMA* dma, const LightboxState& st, const AudioState& audio, float t) {
  float s = max(0.35f, st.scale);
  float boostAmt = 0.45f + audio.energy * 0.95f + audio.beatDecay * 0.55f;
  for (int x = 0; x < 64; x++) {
    int bandIdx = min(15, (x * 16) / 64);
    float bandE = audio.bands[bandIdx];
    float nx = (x / 64.0f) * s;
    for (int y = 0; y < 64; y++) {
      float ny = y / 64.0f;
      float curtain = sinf(nx * 5.6f + t * (1.1f + audio.bass * 1.2f) + sinf(ny * 2.8f - t * 0.7f) * (1.2f + audio.mid)) * 0.5f + 0.5f;
      float center = 0.46f - bandE * 0.24f - audio.bass * 0.10f;
      float d = (ny - center + curtain * 0.14f) * (2.6f - min(1.0f, audio.beatDecay * 0.6f));
      float env = expf(-(d * d));
      float intensity = (curtain * 0.6f + bandE * 0.55f) * env * boostAmt;
      Rgb8 c = samplePalette3(st.palette, constrain(0.18f + intensity * 0.82f + audio.treble * 0.15f, 0.0f, 1.0f));
      float k = 0.14f + min(1.1f, intensity);
      dma->drawPixelRGB888(x, y, min(255.0f, c.r * k), min(255.0f, c.g * k), min(255.0f, c.b * k));
    }
  }
}

inline void renderAlbumEq(MatrixPanel_I2S_DMA* dma, const LightboxState& st, const AudioState& audio, float t) {
  static float peakHold[16] = {0};

  // Top 28px: Smooth album-palette aura + live track/artist marquee
  for (int y = 0; y < 28; y++) {
    float ny = y / 28.0f;
    for (int x = 0; x < 64; x++) {
      float nx = x / 64.0f;
      float shimmer = sinf(nx * 5.0f + t * 1.2f + ny * 2.0f) * 0.12f;
      Rgb8 c = samplePalette3(st.palette, constrain(nx * 0.65f + ny * 0.35f + shimmer, 0.0f, 1.0f));
      float k = 0.28f + audio.beatDecay * 0.18f;
      dma->drawPixelRGB888(x, y, c.r * k, c.g * k, c.b * k);
    }
  }

  // Bottom 36px: Dark stage for crisp 16-band EQ bars
  dma->fillRect(0, 28, 64, 36, dma->color565(st.palette[0].r / 7, st.palette[0].g / 7, st.palette[0].b / 7));
  dma->drawFastHLine(0, 28, 64, dma->color565(st.palette[1].r / 2, st.palette[1].g / 2, st.palette[1].b / 2));

  // Scrolling Spotify track title & artist (or live mic indicator when no Spotify track)
  String line1 = st.spotifyTitle.length() > 0 ? st.spotifyTitle : String("LIVE MUSIC");
  String line2 = st.spotifyArtist.length() > 0 ? st.spotifyArtist : String("ROOM AUDIO FFT");
  line1.toUpperCase();
  line2.toUpperCase();

  dma->setTextWrap(false);
  dma->setTextSize(1);

  auto drawMarquee = [&](const String& txt, int y, Rgb8 col, float speedPx) {
    int w = txt.length() * 6;
    int x = (w <= 60) ? (64 - w) / 2 : (64 - static_cast<int>(fmodf(t * speedPx, static_cast<float>(w + 68))));
    dma->setTextColor(dma->color565(0, 0, 0));
    dma->setCursor(x + 1, y + 1);
    dma->print(txt);
    dma->setTextColor(dma->color565(col.r, col.g, col.b));
    dma->setCursor(x, y);
    dma->print(txt);
  };

  drawMarquee(line1, 5, {255, 255, 255}, 18.0f);
  drawMarquee(line2, 16, st.palette[2], 14.0f);

  // Bottom 16-band live EQ with peak hold
  for (int b = 0; b < 16; b++) {
    int barH = static_cast<int>(constrain(audio.bands[b], 0.0f, 1.0f) * 32.0f);
    if (barH >= peakHold[b]) peakHold[b] = barH;
    else peakHold[b] = max(0.0f, peakHold[b] - 0.35f);

    int x0 = b * 4;
    for (int h = 0; h < barH; h++) {
      Rgb8 c = samplePalette3(st.palette, 0.2f + (h / 32.0f) * 0.8f);
      dma->drawFastHLine(x0, 62 - h, 3, dma->color565(c.r, c.g, c.b));
    }
    int py = max(30, static_cast<int>(62 - peakHold[b]));
    dma->drawFastHLine(x0, py, 3, dma->color565(255, 255, 255));
  }
}

inline void renderClock(MatrixPanel_I2S_DMA* dma, const LightboxState& st, float t) {
  renderWaves(dma, st, t * 0.55f);
  // Subtle dark tint behind clock text for crisp readability
  for (int y = 16; y < 48; y++) {
    for (int x = 4; x < 60; x++) {
      // Gentle vignette box
      if (y == 16 || y == 47 || x == 4 || x == 59) continue;
    }
  }
  struct tm timeinfo;
  if (!getLocalTime(&timeinfo, 10)) {
    dma->setTextSize(1);
    dma->setTextColor(dma->color565(255, 255, 255));
    dma->setCursor(12, 28);
    dma->print("SYNCING");
    return;
  }

  int hr = st.clock24h ? timeinfo.tm_hour : (timeinfo.tm_hour % 12 ? timeinfo.tm_hour % 12 : 12);
  char buf[8];
  snprintf(buf, sizeof(buf), "%d:%02d", hr, timeinfo.tm_min);

  dma->setTextSize(2);
  dma->setTextColor(dma->color565(255, 255, 255));
  dma->setCursor(strlen(buf) <= 4 ? 10 : 4, 22);
  dma->print(buf);
}

inline const uint8_t* glyph3x5(char c) {
  static const uint8_t G_SPACE[5] = {0, 0, 0, 0, 0};
  static const uint8_t G_DIGITS[10][5] = {
    {0b111, 0b101, 0b101, 0b101, 0b111}, // 0
    {0b010, 0b110, 0b010, 0b010, 0b111}, // 1
    {0b111, 0b001, 0b111, 0b100, 0b111}, // 2
    {0b111, 0b001, 0b111, 0b001, 0b111}, // 3
    {0b101, 0b101, 0b111, 0b001, 0b001}, // 4
    {0b111, 0b100, 0b111, 0b001, 0b111}, // 5
    {0b111, 0b100, 0b111, 0b101, 0b111}, // 6
    {0b111, 0b001, 0b010, 0b010, 0b010}, // 7
    {0b111, 0b101, 0b111, 0b101, 0b111}, // 8
    {0b111, 0b101, 0b111, 0b001, 0b111}, // 9
  };
  static const uint8_t G_ALPHA[26][5] = {
    {0b010, 0b101, 0b111, 0b101, 0b101}, // A
    {0b110, 0b101, 0b110, 0b101, 0b110}, // B
    {0b011, 0b100, 0b100, 0b100, 0b011}, // C
    {0b110, 0b101, 0b101, 0b101, 0b110}, // D
    {0b111, 0b100, 0b110, 0b100, 0b111}, // E
    {0b111, 0b100, 0b110, 0b100, 0b100}, // F
    {0b011, 0b100, 0b101, 0b101, 0b011}, // G
    {0b101, 0b101, 0b111, 0b101, 0b101}, // H
    {0b111, 0b010, 0b010, 0b010, 0b111}, // I
    {0b001, 0b001, 0b001, 0b101, 0b111}, // J
    {0b101, 0b101, 0b110, 0b101, 0b101}, // K
    {0b100, 0b100, 0b100, 0b100, 0b111}, // L
    {0b101, 0b111, 0b111, 0b101, 0b101}, // M
    {0b110, 0b101, 0b101, 0b101, 0b101}, // N
    {0b111, 0b101, 0b101, 0b101, 0b111}, // O
    {0b111, 0b101, 0b111, 0b100, 0b100}, // P
    {0b111, 0b101, 0b101, 0b111, 0b001}, // Q
    {0b110, 0b101, 0b110, 0b101, 0b101}, // R
    {0b011, 0b100, 0b010, 0b001, 0b110}, // S
    {0b111, 0b010, 0b010, 0b010, 0b010}, // T
    {0b101, 0b101, 0b101, 0b101, 0b111}, // U
    {0b101, 0b101, 0b101, 0b101, 0b010}, // V
    {0b101, 0b101, 0b111, 0b111, 0b101}, // W
    {0b101, 0b101, 0b010, 0b101, 0b101}, // X
    {0b101, 0b101, 0b010, 0b010, 0b010}, // Y
    {0b111, 0b001, 0b010, 0b100, 0b111}, // Z
  };
  static const uint8_t G_COLON[5] = {0b000, 0b010, 0b000, 0b010, 0b000};
  static const uint8_t G_DASH[5]  = {0b000, 0b000, 0b111, 0b000, 0b000};
  static const uint8_t G_DOT[5]   = {0b000, 0b000, 0b000, 0b000, 0b010};
  static const uint8_t G_SLASH[5] = {0b001, 0b001, 0b010, 0b100, 0b100};

  if (c >= 'a' && c <= 'z') c = c - 'a' + 'A';
  if (c >= '0' && c <= '9') return G_DIGITS[c - '0'];
  if (c >= 'A' && c <= 'Z') return G_ALPHA[c - 'A'];
  if (c == ':') return G_COLON;
  if (c == '-') return G_DASH;
  if (c == '.') return G_DOT;
  if (c == '/') return G_SLASH;
  return G_SPACE;
}

inline void drawText3x5(MatrixPanel_I2S_DMA* dma, const char* text, int x, int y, Rgb8 col) {
  int cx = x;
  for (size_t i = 0; text[i] != '\0'; i++) {
    const uint8_t* g = glyph3x5(text[i]);
    for (int row = 0; row < 5; row++) {
      uint8_t bits = g[row];
      for (int bit = 0; bit < 3; bit++) {
        if (bits & (1 << (2 - bit))) {
          int px = cx + bit;
          int py = y + row;
          if (px >= 0 && px < 64 && py >= 0 && py < 64) {
            dma->drawPixelRGB888(px, py, col.r, col.g, col.b);
          }
        }
      }
    }
    cx += 4;
  }
}

inline void renderMta(MatrixPanel_I2S_DMA* dma, const LightboxState& st) {
  // Deep transit-sign obsidian background + header bar
  dma->fillScreenRGB888(5, 6, 9);
  dma->fillRect(0, 0, 64, 9, dma->color565(18, 20, 28));
  dma->drawFastHLine(0, 9, 64, dma->color565(120, 90, 20));

  // Header left: short station name (max 10 chars in crisp 3x5 font = 39px)
  String hdr = st.mtaStationName.length() > 0 ? st.mtaStationName : String("NYC MTA");
  int dashIdx = hdr.indexOf('-');
  if (dashIdx > 0 && dashIdx <= 10) hdr = hdr.substring(0, dashIdx);
  if (hdr.length() > 10) hdr = hdr.substring(0, 10);
  hdr.trim();
  drawText3x5(dma, hdr.c_str(), 2, 2, {251, 191, 36});

  // Header right: compact live clock (H:MM, right-aligned to x=62)
  struct tm timeinfo;
  if (getLocalTime(&timeinfo, 5)) {
    int hr = st.clock24h ? timeinfo.tm_hour : (timeinfo.tm_hour % 12 ? timeinfo.tm_hour % 12 : 12);
    char clk[8];
    snprintf(clk, sizeof(clk), "%d:%02d", hr, timeinfo.tm_min);
    int clkW = strlen(clk) * 4 - 1;
    drawText3x5(dma, clk, 62 - clkW, 2, {175, 188, 205});
  }

  if (st.mtaCount <= 0) {
    drawText3x5(dma, "LOADING MTA", 10, 28, {251, 191, 36});
    drawText3x5(dma, "LIVE FEED..", 10, 36, {148, 163, 184});
    return;
  }

  // Up to 4 spacious arrival rows (13px pitch, 14-18px gap before right-aligned ETA)
  for (int i = 0; i < st.mtaCount && i < 4; i++) {
    const MtaRow& row = st.mtaRows[i];
    int y = 12 + i * 13;

    // Circular MTA route bullet (9x9px, radius 4) + centered 3x5 glyph
    dma->fillCircle(6, y + 4, 4, dma->color565(row.color.r, row.color.g, row.color.b));
    char routeCh[2] = { row.route[0] ? row.route[0] : '?', '\0' };
    drawText3x5(dma, routeCh, 5, y + 2, row.textColor);

    // Direction label (MANHTN / BKLYN / UPTOWN / DOWNTN, max 7 chars -> x=14..41)
    char shortDest[8];
    strncpy(shortDest, row.dest, 7);
    shortDest[7] = '\0';
    drawText3x5(dma, shortDest, 14, y + 2, {238, 242, 248});

    // Right-aligned ETA ending cleanly at x=62 (zero overlap/clipping)
    char eta[8];
    if (row.minutes <= 0) strcpy(eta, "NOW");
    else snprintf(eta, sizeof(eta), "%dM", min(row.minutes, 99));
    int etaW = strlen(eta) * 4 - 1;
    Rgb8 etaCol = (row.minutes <= 2) ? Rgb8{52, 211, 153} : Rgb8{251, 191, 36};
    drawText3x5(dma, eta, 62 - etaW, y + 2, etaCol);

    // Subtle row divider
    if (i < min(st.mtaCount, 4) - 1) {
      dma->drawFastHLine(2, y + 11, 60, dma->color565(32, 37, 48));
    }
  }
}

inline void renderSetupPortal(MatrixPanel_I2S_DMA* dma) {
  dma->fillScreenRGB888(6, 10, 20);
  dma->drawRect(0, 0, 64, 64, dma->color565(56, 189, 248));

  dma->setTextSize(1);
  dma->setTextColor(dma->color565(251, 191, 36));
  dma->setCursor(10, 6);
  dma->print("WIFI");
  dma->setCursor(10, 16);
  dma->print("SETUP");

  dma->setTextColor(dma->color565(56, 189, 248));
  dma->setCursor(4, 30);
  dma->print("Join AP:");

  dma->setTextColor(dma->color565(255, 255, 255));
  dma->setCursor(4, 40);
  dma->print("Lightbox");
  dma->setCursor(4, 50);
  dma->print("-Setup");
}

inline Rgb8 hsvToRgb(float hueDeg) {
  float h = fmodf(fmodf(hueDeg, 360.0f) + 360.0f, 360.0f);
  float x = 1.0f - fabsf(fmodf(h / 60.0f, 2.0f) - 1.0f);
  float r = 0, g = 0, b = 0;
  if (h < 60) { r = 1; g = x; }
  else if (h < 120) { r = x; g = 1; }
  else if (h < 180) { g = 1; b = x; }
  else if (h < 240) { g = x; b = 1; }
  else if (h < 300) { r = x; b = 1; }
  else { r = 1; b = x; }
  return {
    static_cast<uint8_t>(r * 255.0f),
    static_cast<uint8_t>(g * 255.0f),
    static_cast<uint8_t>(b * 255.0f)
  };
}

inline void renderText(MatrixPanel_I2S_DMA* dma, const LightboxState& st, float t) {
  // 1) Render background layer
  if (st.textBackdrop == "waves") {
    renderWaves(dma, st, t * 0.55f);
  } else if (st.textBackdrop == "aurora") {
    renderAurora(dma, st, t * 0.55f);
  } else if (st.textBackdrop == "gradient") {
    renderPlasma(dma, st, t * 0.35f);
  } else {
    dma->fillScreenRGB888(4, 5, 8);
  }

  String msg = st.textMessage.length() > 0 ? st.textMessage : String("LIGHTBOX");
  msg.toUpperCase();

  uint8_t sz = constrain(st.textSize, 1, 3);
  int charW = 6 * sz;
  int charH = 8 * sz;
  bool bold = (st.textFont == "bold_block");

  // Resolve text color (solid, theme palette sweep, or animated rainbow)
  Rgb8 col = st.textColor;
  if (st.textColorMode == "palette") {
    float wave = 0.5f + 0.5f * sinf(t * 1.4f);
    col = samplePalette3(st.palette, 0.4f + wave * 0.6f);
  } else if (st.textColorMode == "rainbow") {
    col = hsvToRgb(t * 75.0f);
  }

  dma->setTextWrap(false);
  dma->setTextSize(sz);

  auto drawLine = [&](const String& line, int x, int y) {
    // Drop shadow for legibility over ambient backgrounds
    dma->setTextColor(dma->color565(0, 0, 0));
    dma->setCursor(x + 1, y + 1);
    dma->print(line);

    dma->setTextColor(dma->color565(col.r, col.g, col.b));
    dma->setCursor(x, y);
    dma->print(line);
    if (bold) {
      dma->setCursor(x + 1, y);
      dma->print(line);
    }
  };

  if (st.textScrolling) {
    int textW = msg.length() * charW;
    int travel = textW + 72;
    float pxPerSec = max(8.0f, static_cast<float>(st.textScrollSpeed));
    int offset = static_cast<int>(fmodf((millis() / 1000.0f) * pxPerSec, static_cast<float>(travel)));
    int x = 66 - offset;
    int y = max(2, (64 - charH) / 2);
    drawLine(msg, x, y);
  } else {
    // Word-wrap into up to 4 centered lines for static mode
    int maxChars = max(1, 60 / charW);
    String lines[4];
    int lineCount = 0;
    int pos = 0;
    while (pos < static_cast<int>(msg.length()) && lineCount < 4) {
      while (pos < static_cast<int>(msg.length()) && msg[pos] == ' ') pos++;
      if (pos >= static_cast<int>(msg.length())) break;
      int end = min(static_cast<int>(msg.length()), pos + maxChars);
      if (end < static_cast<int>(msg.length()) && msg[end] != ' ') {
        int spaceIdx = msg.lastIndexOf(' ', end);
        if (spaceIdx > pos) end = spaceIdx;
      }
      lines[lineCount++] = msg.substring(pos, end);
      pos = end;
    }

    int totalH = lineCount * (charH + 2) - 2;
    int startY = max(2, (64 - totalH) / 2);
    for (int i = 0; i < lineCount; i++) {
      int lw = lines[i].length() * charW;
      int x = max(1, (64 - lw) / 2);
      drawLine(lines[i], x, startY + i * (charH + 2));
    }
  }
}

} // namespace LightboxShaders
