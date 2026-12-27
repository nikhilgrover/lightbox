#pragma once
#include <Arduino.h>
#include <Wire.h>

/**
 * Lightweight zero-dependency I2C driver for the onboard QST QMI8658 6-axis IMU
 * (7-bit address 0x6B or 0x6A, WHO_AM_I = 0x05) on Waveshare SKU 34422.
 *
 * Provides:
 *  - Auto-orientation (0/1/2/3 = 0/90/180/270 deg) with 600ms hysteresis & flat-desk lock
 *  - Double-tap ("knock-knock") gesture detector to cycle favorite presets on the frame
 */
class Qmi8658Imu {
public:
  bool begin() {
    addr_ = 0;
    const uint8_t candidates[2] = {0x6B, 0x6A};
    for (uint8_t a : candidates) {
      uint8_t who = 0;
      if (readRegs(a, 0x00, &who, 1) && who == 0x05) {
        addr_ = a;
        break;
      }
    }

    if (addr_ == 0) {
      Serial.println("[IMU] QMI8658 not detected at 0x6B/0x6A");
      ready_ = false;
      return false;
    }

    // Software reset QMI8658 (0x60 = 0xB0)
    writeReg(0x60, 0xB0);
    delay(15);

    // CTRL1 (0x02): 0x60 = address auto-increment + internal clock / little-endian (Waveshare standard)
    writeReg(0x02, 0x60);
    // CTRL2 (0x03): Accel ±4g (0b001 << 4 = 0x10), 250 Hz ODR (0x05) -> 0x15 (8192 LSB/g)
    writeReg(0x03, 0x15);
    // CTRL5 (0x06): Enable accelerometer low-pass filter (0x11)
    writeReg(0x06, 0x11);
    // CTRL7 (0x08): Enable accelerometer + gyroscope (0x03)
    writeReg(0x08, 0x03);
    delay(25);

    ready_ = true;
    float x = 0, y = 0, z = 0;
    if (readAccelG(x, y, z)) {
      ax_ = x; ay_ = y; az_ = z;
      baselineMag_ = sqrtf(x * x + y * y + z * z);
      Serial.printf("[IMU] QMI8658 at 0x%02X OK (ax=%.2f ay=%.2f az=%.2f)\n",
                    addr_, ax_, ay_, az_);
    } else {
      Serial.printf("[IMU] QMI8658 detected at 0x%02X\n", addr_);
    }
    return true;
  }

  bool isReady() const { return ready_; }
  uint8_t address() const { return addr_; }
  float ax() const { return ax_; }
  float ay() const { return ay_; }
  float az() const { return az_; }
  uint8_t detectedRotation() const { return stableRot_; }

  /**
   * Polls accel at ~25 Hz (call in Core 0 loop).
   * Returns true if a clean double-tap ("knock-knock") gesture was just detected.
   */
  bool poll(bool enableDoubleTap) {
    if (!ready_) return false;
    unsigned long now = millis();
    if (now - lastPollMs_ < 35) return false;
    lastPollMs_ = now;

    float x = 0, y = 0, z = 0;
    if (!readAccelG(x, y, z)) return false;

    // Low-pass smoothed gravity vector for rock-solid orientation
    ax_ = ax_ * 0.80f + x * 0.20f;
    ay_ = ay_ * 0.80f + y * 0.20f;
    az_ = az_ * 0.80f + z * 0.20f;

    // 1. Auto-orientation with hysteresis (calibrated for Waveshare SKU 34422 mounted on HUB75 IN:
    //    upright 0 deg -> gravity along +X (~+1.0g); ignore when lying flat face-up/down on a desk)
    if (fabsf(az_) < 0.72f) {
      int cand = -1;
      if (ax_ > 0.65f && fabsf(ay_) < 0.48f)       cand = 0; // Upright (0 deg)
      else if (ay_ > 0.65f && fabsf(ax_) < 0.48f)  cand = 1; // Rotated 90 deg
      else if (ax_ < -0.65f && fabsf(ay_) < 0.48f) cand = 2; // Upside-down (180 deg)
      else if (ay_ < -0.65f && fabsf(ax_) < 0.48f) cand = 3; // Rotated 270 deg

      if (cand >= 0 && cand != stableRot_) {
        if (cand != pendingRot_) {
          pendingRot_ = cand;
          pendingSinceMs_ = now;
        } else if (now - pendingSinceMs_ >= 650) {
          stableRot_ = static_cast<uint8_t>(cand);
          pendingRot_ = -1;
          Serial.printf("[IMU] Auto-rotation -> %u (%u deg)\n",
                        stableRot_, static_cast<unsigned>(stableRot_ * 90));
        }
      } else {
        pendingRot_ = -1;
      }
    } else {
      pendingRot_ = -1;
    }

    // 2. Crisp Double-Tap ("knock-knock") gesture detector
    float mag = sqrtf(x * x + y * y + z * z);
    float jerk = fabsf(mag - baselineMag_);
    baselineMag_ = baselineMag_ * 0.90f + mag * 0.10f;

    if (!enableDoubleTap) {
      firstTapMs_ = 0;
      return false;
    }

    if (now < tapCooldownUntilMs_) return false;

    if (jerk > 0.42f && !inSpike_) {
      inSpike_ = true;
      if (firstTapMs_ == 0) {
        firstTapMs_ = now;
      } else {
        unsigned long dt = now - firstTapMs_;
        if (dt >= 130 && dt <= 580) {
          // Confirmed double-tap!
          firstTapMs_ = 0;
          tapCooldownUntilMs_ = now + 1200;
          Serial.printf("[IMU] Double-tap detected (dt=%lums, jerk=%.2fg)!\n", dt, jerk);
          return true;
        } else if (dt > 580) {
          firstTapMs_ = now;
        }
      }
    } else if (jerk < 0.18f) {
      inSpike_ = false;
    }

    if (firstTapMs_ > 0 && now - firstTapMs_ > 620) {
      firstTapMs_ = 0;
    }
    return false;
  }

private:
  bool writeReg(uint8_t reg, uint8_t val) {
    Wire.beginTransmission(addr_);
    Wire.write(reg);
    Wire.write(val);
    return Wire.endTransmission() == 0;
  }

  bool readRegs(uint8_t addr, uint8_t startReg, uint8_t* out, uint8_t len) {
    Wire.beginTransmission(addr);
    Wire.write(startReg);
    if (Wire.endTransmission(false) != 0) return false;
    if (Wire.requestFrom(addr, len) != len) return false;
    for (uint8_t i = 0; i < len; i++) out[i] = Wire.read();
    return true;
  }

  bool readAccelG(float& x, float& y, float& z) {
    uint8_t buf[6] = {0};
    if (!readRegs(addr_, 0x35, buf, 6)) return false;
    int16_t rx = static_cast<int16_t>((static_cast<uint16_t>(buf[1]) << 8) | buf[0]);
    int16_t ry = static_cast<int16_t>((static_cast<uint16_t>(buf[3]) << 8) | buf[2]);
    int16_t rz = static_cast<int16_t>((static_cast<uint16_t>(buf[5]) << 8) | buf[4]);
    constexpr float LSB_PER_G = 8192.0f; // ±4g full-scale
    x = rx / LSB_PER_G;
    y = ry / LSB_PER_G;
    z = rz / LSB_PER_G;
    return true;
  }

  bool ready_ = false;
  uint8_t addr_ = 0;
  float ax_ = 0.0f, ay_ = -1.0f, az_ = 0.0f;
  float baselineMag_ = 1.0f;
  uint8_t stableRot_ = 0;
  int pendingRot_ = -1;
  unsigned long pendingSinceMs_ = 0;
  unsigned long lastPollMs_ = 0;
  bool inSpike_ = false;
  unsigned long firstTapMs_ = 0;
  unsigned long tapCooldownUntilMs_ = 0;
};
