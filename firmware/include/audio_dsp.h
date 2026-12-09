#pragma once
#include <Arduino.h>
#include <arduinoFFT.h>
#include <driver/i2s_std.h>
#include "board_pins.h"
#include "config_model.h"

/**
 * Real-time I2S Audio FFT & AGC Beat Detector for Waveshare ESP32-S3 dual-mic array.
 * Uses the modern ESP-IDF 5+ i2s_std driver (compatible with arduino-esp32 3.x / 4.x).
 * Captures 512-sample windows at 16kHz (~32ms), computes 16 logarithmic frequency bands,
 * and emits smooth bass/mid/treble + beat decay envelopes identical to web/src/engine/audioAnalyzer.ts.
 */
class AudioDsp {
public:
  static constexpr uint16_t SAMPLES = 512;
  static constexpr double SAMPLE_RATE = 16000.0;

  bool begin() {
    i2s_chan_config_t chan_cfg = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_0, I2S_ROLE_MASTER);
    if (i2s_new_channel(&chan_cfg, nullptr, &rxHandle_) != ESP_OK) {
      return false;
    }

    i2s_std_config_t std_cfg = {
      .clk_cfg = I2S_STD_CLK_DEFAULT_CONFIG(static_cast<uint32_t>(SAMPLE_RATE)),
      .slot_cfg = I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(
        I2S_DATA_BIT_WIDTH_16BIT,
        I2S_SLOT_MODE_MONO
      ),
      .gpio_cfg = {
        .mclk = static_cast<gpio_num_t>(I2S_MCLK_PIN),
        .bclk = static_cast<gpio_num_t>(I2S_BCLK_PIN),
        .ws = static_cast<gpio_num_t>(I2S_WS_PIN),
        .dout = I2S_GPIO_UNUSED,
        .din = static_cast<gpio_num_t>(I2S_DIN_PIN),
        .invert_flags = {
          .mclk_inv = false,
          .bclk_inv = false,
          .ws_inv = false,
        },
      },
    };

    if (i2s_channel_init_std_mode(rxHandle_, &std_cfg) != ESP_OK) {
      return false;
    }
    if (i2s_channel_enable(rxHandle_) != ESP_OK) {
      return false;
    }

    initialized_ = true;
    return true;
  }

  void sample(AudioState& out, float sensitivity) {
    if (!initialized_ || !rxHandle_) {
      out.beatDecay *= 0.9f;
      return;
    }

    size_t bytesRead = 0;
    if (i2s_channel_read(rxHandle_, rawBuf_, sizeof(rawBuf_), &bytesRead, 20) != ESP_OK ||
        bytesRead < sizeof(rawBuf_)) {
      return;
    }

    for (uint16_t i = 0; i < SAMPLES; i++) {
      vReal_[i] = static_cast<double>(rawBuf_[i]) / 32768.0;
      vImag_[i] = 0.0;
    }

    fft_.windowing(FFTWindow::Hann, FFTDirection::Forward);
    fft_.compute(FFTDirection::Forward);
    fft_.complexToMagnitude();

    // Fold 256 bins into 16 log-spaced frequency bands
    int binStart = 2;
    float frameMax = 0.05f;
    float rawBands[16] = {0};

    for (int b = 0; b < 16; b++) {
      int span = max(1, static_cast<int>(powf(1.36f, b)));
      int binEnd = min(SAMPLES / 2, binStart + span);
      float sum = 0.0f;
      for (int i = binStart; i < binEnd; i++) {
        sum += static_cast<float>(vReal_[i]);
      }
      rawBands[b] = sum / max(1, binEnd - binStart);
      if (rawBands[b] > frameMax) frameMax = rawBands[b];
      binStart = binEnd;
    }

    agcPeak_ = agcPeak_ * 0.985f + max(frameMax, 0.15f) * 0.015f;
    float gain = (sensitivity / max(0.15f, agcPeak_)) * 0.85f;

    for (int b = 0; b < 16; b++) {
      float scaled = constrain(rawBands[b] * gain - 0.05f, 0.0f, 1.0f);
      smoothBands_[b] = (scaled > smoothBands_[b])
        ? smoothBands_[b] * 0.35f + scaled * 0.65f
        : smoothBands_[b] * 0.78f + scaled * 0.22f;
      out.bands[b] = smoothBands_[b];
    }

    out.bass = (out.bands[0] + out.bands[1] + out.bands[2] + out.bands[3]) * 0.25f;
    out.mid = (out.bands[4] + out.bands[5] + out.bands[6] + out.bands[7] + out.bands[8] + out.bands[9]) / 6.0f;
    out.treble = (out.bands[10] + out.bands[11] + out.bands[12] + out.bands[13] + out.bands[14] + out.bands[15]) / 6.0f;
    out.energy = out.bass * 0.5f + out.mid * 0.35f + out.treble * 0.15f;

    runningAvgBass_ = runningAvgBass_ * 0.94f + out.bass * 0.06f;
    unsigned long now = millis();
    if (out.bass > runningAvgBass_ * 1.38f && out.bass > 0.22f && now - lastBeatMs_ > 210) {
      lastBeatMs_ = now;
      out.beatDecay = 1.0f;
    } else {
      out.beatDecay *= 0.86f;
    }
  }

private:
  bool initialized_ = false;
  i2s_chan_handle_t rxHandle_ = nullptr;
  int16_t rawBuf_[SAMPLES];
  double vReal_[SAMPLES];
  double vImag_[SAMPLES];
  ArduinoFFT<double> fft_ = ArduinoFFT<double>(vReal_, vImag_, SAMPLES, SAMPLE_RATE);

  float smoothBands_[16] = {0};
  float agcPeak_ = 0.35f;
  float runningAvgBass_ = 0.15f;
  unsigned long lastBeatMs_ = 0;
};
