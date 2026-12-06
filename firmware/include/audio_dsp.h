#pragma once
#include <Arduino.h>
#include <arduinoFFT.h>
#include <driver/i2s.h>
#include "board_pins.h"
#include "config_model.h"

/**
 * Real-time I2S Audio FFT & AGC Beat Detector for Waveshare ESP32-S3 dual-mic array.
 * Captures 512-sample windows at 16kHz (~32ms), computes 16 logarithmic frequency bands,
 * and emits smooth bass/mid/treble + beat decay envelopes identical to web/src/engine/audioAnalyzer.ts.
 */
class AudioDsp {
public:
  static constexpr uint16_t SAMPLES = 512;
  static constexpr double SAMPLE_RATE = 16000.0;

  bool begin() {
    i2s_config_t i2s_cfg = {
      .mode = static_cast<i2s_mode_t>(I2S_MODE_MASTER | I2S_MODE_RX),
      .sample_rate = static_cast<uint32_t>(SAMPLE_RATE),
      .bits_per_sample = I2S_BITS_PER_SAMPLE_16BIT,
      .channel_format = I2S_CHANNEL_FMT_ONLY_LEFT,
      .communication_format = I2S_COMM_FORMAT_STAND_I2S,
      .intr_alloc_flags = ESP_INTR_FLAG_LEVEL1,
      .dma_buf_count = 4,
      .dma_buf_len = 256,
      .use_apll = false,
      .tx_desc_auto_clear = false,
      .fixed_mclk = 0
    };

    i2s_pin_config_t pin_cfg = {
      .mck_io_num = I2S_MCLK_PIN,
      .bck_io_num = I2S_BCLK_PIN,
      .ws_io_num = I2S_WS_PIN,
      .data_out_num = I2S_PIN_NO_CHANGE,
      .data_in_num = I2S_DIN_PIN
    };

    if (i2s_driver_install(I2S_NUM_0, &i2s_cfg, 0, nullptr) != ESP_OK) return false;
    if (i2s_set_pin(I2S_NUM_0, &pin_cfg) != ESP_OK) return false;
    initialized = true;
    return true;
  }

  void sample(AudioState& out, float sensitivity) {
    if (!initialized) {
      out.beatDecay *= 0.9f;
      return;
    }

    size_t bytesRead = 0;
    i2s_read(I2S_NUM_0, rawBuf, sizeof(rawBuf), &bytesRead, 20 / portTICK_PERIOD_MS);
    if (bytesRead < sizeof(rawBuf)) return;

    for (uint16_t i = 0; i < SAMPLES; i++) {
      vReal[i] = static_cast<double>(rawBuf[i]) / 32768.0;
      vImag[i] = 0.0;
    }

    fft.windowing(FFTWindow::Hann, FFTDirection::Forward);
    fft.compute(FFTDirection::Forward);
    fft.complexToMagnitude();

    // Fold 256 bins into 16 log-spaced frequency bands
    int binStart = 2;
    float frameMax = 0.05f;
    float rawBands[16] = {0};

    for (int b = 0; b < 16; b++) {
      int span = max(1, static_cast<int>(powf(1.36f, b)));
      int binEnd = min(SAMPLES / 2, binStart + span);
      float sum = 0.0f;
      for (int i = binStart; i < binEnd; i++) {
        sum += static_cast<float>(vReal[i]);
      }
      rawBands[b] = sum / max(1, binEnd - binStart);
      if (rawBands[b] > frameMax) frameMax = rawBands[b];
      binStart = binEnd;
    }

    agcPeak = agcPeak * 0.985f + max(frameMax, 0.15f) * 0.015f;
    float gain = (sensitivity / max(0.15f, agcPeak)) * 0.85f;

    for (int b = 0; b < 16; b++) {
      float scaled = constrain(rawBands[b] * gain - 0.05f, 0.0f, 1.0f);
      smoothBands[b] = (scaled > smoothBands[b])
        ? smoothBands[b] * 0.35f + scaled * 0.65f
        : smoothBands[b] * 0.78f + scaled * 0.22f;
      out.bands[b] = smoothBands[b];
    }

    out.bass = (out.bands[0] + out.bands[1] + out.bands[2] + out.bands[3]) * 0.25f;
    out.mid = (out.bands[4] + out.bands[5] + out.bands[6] + out.bands[7] + out.bands[8] + out.bands[9]) / 6.0f;
    out.treble = (out.bands[10] + out.bands[11] + out.bands[12] + out.bands[13] + out.bands[14] + out.bands[15]) / 6.0f;
    out.energy = out.bass * 0.5f + out.mid * 0.35f + out.treble * 0.15f;

    runningAvgBass = runningAvgBass * 0.94f + out.bass * 0.06f;
    unsigned long now = millis();
    if (out.bass > runningAvgBass * 1.38f && out.bass > 0.22f && now - lastBeatMs > 210) {
      lastBeatMs = now;
      out.beatDecay = 1.0f;
    } else {
      out.beatDecay *= 0.86f;
    }
  }

private:
  bool initialized = false;
  int16_t rawBuf[SAMPLES];
  double vReal[SAMPLES];
  double vImag[SAMPLES];
  ArduinoFFT<double> fft = ArduinoFFT<double>(vReal, vImag, SAMPLES, SAMPLE_RATE);

  float smoothBands[16] = {0};
  float agcPeak = 0.35f;
  float runningAvgBass = 0.15f;
  unsigned long lastBeatMs = 0;
};
