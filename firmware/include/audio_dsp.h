#pragma once
#include <Arduino.h>
#include <Wire.h>
#include <arduinoFFT.h>
#include <driver/i2s_std.h>
#include "board_pins.h"
#include "config_model.h"

/**
 * Real-time I2S Audio FFT & AGC Beat Detector for Waveshare ESP32-S3 RGB Matrix (SKU 34422).
 *
 * Hardware chain:
 *   Dual onboard MEMS/ECM microphones -> Everest ES7210 4-ch Audio ADC (I2C @ 0x40..0x43)
 *   -> ESP32-S3 I2S0 RX (MCLK=12, BCLK=43, WS=38, DIN=39) at 16 kHz / 16-bit Philips Stereo.
 *
 * Note: ES7210 requires MCLK (4.096 MHz = 256 * 16kHz) ticking BEFORE I2C register config.
 */
class AudioDsp {
public:
  static constexpr uint16_t SAMPLES = 512;
  static constexpr double SAMPLE_RATE = 16000.0;

  bool begin() {
    // 1. Start ESP32-S3 I2S RX master FIRST so MCLK (4.096 MHz) clocks the ES7210
    i2s_chan_config_t chan_cfg = I2S_CHANNEL_DEFAULT_CONFIG(I2S_NUM_0, I2S_ROLE_MASTER);
    if (i2s_new_channel(&chan_cfg, nullptr, &rxHandle_) != ESP_OK) {
      Serial.println("[Audio] ERROR: i2s_new_channel failed");
      return false;
    }

    i2s_std_config_t std_cfg = {
      .clk_cfg = I2S_STD_CLK_DEFAULT_CONFIG(static_cast<uint32_t>(SAMPLE_RATE)),
      .slot_cfg = I2S_STD_PHILIPS_SLOT_DEFAULT_CONFIG(
        I2S_DATA_BIT_WIDTH_16BIT,
        I2S_SLOT_MODE_STEREO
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
    std_cfg.clk_cfg.mclk_multiple = I2S_MCLK_MULTIPLE_256;

    if (i2s_channel_init_std_mode(rxHandle_, &std_cfg) != ESP_OK) {
      Serial.println("[Audio] ERROR: i2s_channel_init_std_mode failed");
      return false;
    }
    if (i2s_channel_enable(rxHandle_) != ESP_OK) {
      Serial.println("[Audio] ERROR: i2s_channel_enable failed");
      return false;
    }

    delay(15); // Allow MCLK to stabilize before ES7210 I2C init

    // 2. Initialize ES7210 dual-mic ADC over shared I2C bus (SDA=47, SCL=48)
    codecReady_ = initEs7210();
    initialized_ = true;
    return true;
  }

  bool isCodecReady() const { return codecReady_; }
  uint8_t codecAddress() const { return codecAddr_; }

  void sample(AudioState& out, float sensitivity) {
    if (!initialized_ || !rxHandle_) {
      out.beatDecay *= 0.9f;
      return;
    }

    size_t bytesRead = 0;
    if (i2s_channel_read(rxHandle_, rawStereoBuf_, sizeof(rawStereoBuf_), &bytesRead, 45) != ESP_OK ||
        bytesRead < sizeof(rawStereoBuf_)) {
      return;
    }

    // Mix stereo dual-mic channels to mono and compute DC mean
    double mean = 0.0;
    for (uint16_t i = 0; i < SAMPLES; i++) {
      double l = static_cast<double>(rawStereoBuf_[i * 2]) / 32768.0;
      double r = static_cast<double>(rawStereoBuf_[i * 2 + 1]) / 32768.0;
      double mono = (l + r) * 0.5;
      vReal_[i] = mono;
      mean += mono;
    }
    mean /= static_cast<double>(SAMPLES);

    // Subtract DC bias and compute AC RMS
    double sumSq = 0.0;
    for (uint16_t i = 0; i < SAMPLES; i++) {
      vReal_[i] -= mean;
      vImag_[i] = 0.0;
      sumSq += vReal_[i] * vReal_[i];
    }
    float rms = sqrtf(static_cast<float>(sumSq / static_cast<double>(SAMPLES)));
    out.rms = rms;

    // Gentle noise gate so silence doesn't get boosted into random flicker by AGC
    if (rms < 0.0018f) {
      for (int b = 0; b < 16; b++) {
        smoothBands_[b] *= 0.80f;
        out.bands[b] = smoothBands_[b];
      }
      out.bass *= 0.80f;
      out.mid *= 0.80f;
      out.treble *= 0.80f;
      out.energy *= 0.80f;
      out.beatDecay *= 0.84f;
      return;
    }

    fft_.windowing(FFTWindow::Hann, FFTDirection::Forward);
    fft_.compute(FFTDirection::Forward);
    fft_.complexToMagnitude();

    // Fold 256 FFT bins (31.25 Hz/bin) into 16 log-spaced frequency bands (~62 Hz to ~7.5 kHz)
    int binStart = 2;
    float frameMax = 0.04f;
    float rawBands[16] = {0};

    for (int b = 0; b < 16; b++) {
      int span = max(1, static_cast<int>(powf(1.36f, b)));
      int binEnd = min(SAMPLES / 2, binStart + span);
      float sum = 0.0f;
      for (int i = binStart; i < binEnd; i++) {
        sum += static_cast<float>(vReal_[i]);
      }
      // Subtle treble tilt so vocals & hi-hats show cleanly alongside kick/bass
      float tilt = 1.0f + b * 0.07f;
      rawBands[b] = (sum / max(1, binEnd - binStart)) * tilt;
      if (rawBands[b] > frameMax) frameMax = rawBands[b];
      binStart = binEnd;
    }

    // Smooth AGC tracks room volume automatically (quiet background music or loud speaker)
    agcPeak_ = agcPeak_ * 0.975f + max(frameMax, 0.08f) * 0.025f;
    float gain = (sensitivity / max(0.08f, agcPeak_)) * 0.85f;

    for (int b = 0; b < 16; b++) {
      float scaled = constrain(rawBands[b] * gain - 0.04f, 0.0f, 1.0f);
      smoothBands_[b] = (scaled > smoothBands_[b])
        ? smoothBands_[b] * 0.30f + scaled * 0.70f
        : smoothBands_[b] * 0.76f + scaled * 0.24f;
      out.bands[b] = smoothBands_[b];
    }

    out.bass = (out.bands[0] + out.bands[1] + out.bands[2] + out.bands[3]) * 0.25f;
    out.mid = (out.bands[4] + out.bands[5] + out.bands[6] + out.bands[7] + out.bands[8] + out.bands[9]) / 6.0f;
    out.treble = (out.bands[10] + out.bands[11] + out.bands[12] + out.bands[13] + out.bands[14] + out.bands[15]) / 6.0f;
    out.energy = out.bass * 0.5f + out.mid * 0.35f + out.treble * 0.15f;

    runningAvgBass_ = runningAvgBass_ * 0.93f + out.bass * 0.07f;
    unsigned long now = millis();
    if (out.bass > runningAvgBass_ * 1.32f && out.bass > 0.20f && now - lastBeatMs_ > 200) {
      lastBeatMs_ = now;
      out.beatDecay = 1.0f;
    } else {
      out.beatDecay *= 0.86f;
    }
  }

private:
  bool writeReg(uint8_t reg, uint8_t val) {
    Wire.beginTransmission(codecAddr_);
    Wire.write(reg);
    Wire.write(val);
    return Wire.endTransmission() == 0;
  }

  bool initEs7210() {
    Wire.begin(I2C_SDA_PIN, I2C_SCL_PIN, 100000);
    delay(5);

    // Probe all 4 valid ES7210 7-bit I2C addresses (0x40..0x43)
    codecAddr_ = 0;
    for (uint8_t addr = 0x40; addr <= 0x43; addr++) {
      Wire.beginTransmission(addr);
      if (Wire.endTransmission() == 0) {
        codecAddr_ = addr;
        break;
      }
    }

    if (codecAddr_ == 0) {
      Serial.print("[Audio] WARNING: ES7210 not found at 0x40..0x43. I2C scan:");
      for (uint8_t addr = 0x08; addr < 0x78; addr++) {
        Wire.beginTransmission(addr);
        if (Wire.endTransmission() == 0) {
          Serial.printf(" 0x%02X", addr);
        }
      }
      Serial.println();
      return false;
    }

    // Verified Espressif esp-codec-dev / ESPHome ES7210 init for 16kHz 16-bit I2S Philips Slave
    bool ok = true;
    ok &= writeReg(0x00, 0xFF); // Soft reset
    delay(10);
    ok &= writeReg(0x00, 0x32); // Release reset

    // Startup timing & digital HPF defaults
    ok &= writeReg(0x09, 0x30); // TIME_CONTROL0
    ok &= writeReg(0x0A, 0x30); // TIME_CONTROL1
    ok &= writeReg(0x23, 0x2A); // ADC12 HPF
    ok &= writeReg(0x22, 0x0A);
    ok &= writeReg(0x21, 0x2A); // ADC34 HPF
    ok &= writeReg(0x20, 0x0A);

    // I2S Slave mode & analog power / MICBIAS (~2.87V)
    ok &= writeReg(0x08, 0x00); // MODE_CONFIG: Slave
    ok &= writeReg(0x40, 0xC3); // ANALOG: power up VMID & VREF
    ok &= writeReg(0x41, 0x70); // MIC12_BIAS
    ok &= writeReg(0x42, 0x70); // MIC34_BIAS

    // MIC1 & MIC2 PGA enable + +27 dB gain (0x10 = PGA enable, 0x0A = +27 dB)
    ok &= writeReg(0x43, 0x1A); // MIC1_GAIN
    ok &= writeReg(0x44, 0x1A); // MIC2_GAIN
    ok &= writeReg(0x45, 0x1A); // MIC3_GAIN
    ok &= writeReg(0x46, 0x1A); // MIC4_GAIN

    // Individual mic channel power-on
    ok &= writeReg(0x47, 0x08); // MIC1_POWER
    ok &= writeReg(0x48, 0x08); // MIC2_POWER
    ok &= writeReg(0x49, 0x08); // MIC3_POWER
    ok &= writeReg(0x4A, 0x08); // MIC4_POWER

    // Clock tree for MCLK = 4.096 MHz (256 * 16 kHz)
    ok &= writeReg(0x07, 0x20); // OSR = 0x20
    ok &= writeReg(0x02, 0xC1); // MAINCLK: DLL=1, Doubler=1, ADC_DIV=1
    ok &= writeReg(0x03, 0x00); // MCLK source = MCLK pin
    ok &= writeReg(0x04, 0x01); // LRCK_DIVH (256 = 0x0100)
    ok &= writeReg(0x05, 0x00); // LRCK_DIVL

    // Audio interface: 16-bit word length (0x60), Philips I2S (0x00), stereo non-TDM
    ok &= writeReg(0x11, 0x60); // SDP_INTERFACE1
    ok &= writeReg(0x12, 0x00); // SDP_INTERFACE2

    // Power up ADCs, PGAs, internal clocks, and trigger FSM start
    ok &= writeReg(0x4B, 0x00); // MIC12_POWER_UP
    ok &= writeReg(0x4C, 0x00); // MIC34_POWER_UP
    ok &= writeReg(0x06, 0x00); // POWER_DOWN = 0 (all blocks ON)
    ok &= writeReg(0x01, 0x00); // CLOCK_OFF = 0 (all clocks ON)
    ok &= writeReg(0x00, 0x71); // FSM start pulse
    ok &= writeReg(0x00, 0x41); // Active running state

    Serial.printf("[Audio] ES7210 at 0x%02X init %s (16kHz 16-bit stereo I2S, +27dB PGA)\n",
                  codecAddr_, ok ? "OK" : "PARTIAL");
    return ok;
  }

  bool initialized_ = false;
  bool codecReady_ = false;
  uint8_t codecAddr_ = 0;
  i2s_chan_handle_t rxHandle_ = nullptr;
  int16_t rawStereoBuf_[SAMPLES * 2];
  double vReal_[SAMPLES];
  double vImag_[SAMPLES];
  ArduinoFFT<double> fft_ = ArduinoFFT<double>(vReal_, vImag_, SAMPLES, SAMPLE_RATE);

  float smoothBands_[16] = {0};
  float agcPeak_ = 0.25f;
  float runningAvgBass_ = 0.12f;
  unsigned long lastBeatMs_ = 0;
};
