#pragma once
#include <Arduino.h>
#include <Wire.h>

/**
 * Lightweight zero-dependency I2C driver for the onboard Sensirion SHTC3
 * temperature & humidity sensor (7-bit address 0x70) on Waveshare SKU 34422.
 * Shares Wire bus (SDA=47, SCL=48) already initialized by AudioDsp::begin().
 */
class Shtc3Sensor {
public:
  static constexpr uint8_t I2C_ADDR = 0x70;

  bool begin() {
    Wire.beginTransmission(I2C_ADDR);
    if (Wire.endTransmission() != 0) {
      Serial.println("[Sensor] SHTC3 not detected at 0x70");
      ready_ = false;
      return false;
    }
    ready_ = true;
    float tf = 0.0f, rh = 0.0f;
    if (read(tf, rh)) {
      Serial.printf("[Sensor] SHTC3 at 0x70 OK (%.1f F, %.0f%% RH)\n", tf, rh);
    } else {
      Serial.println("[Sensor] SHTC3 detected at 0x70 (first read deferred)");
    }
    return true;
  }

  bool isReady() const { return ready_; }

  bool read(float& outTempF, float& outHumidity) {
    if (!ready_) return false;

    // 1. Wake up SHTC3 (0x3517)
    if (!sendCmd(0x35, 0x17)) return false;
    delay(1);

    // 2. Normal-mode measurement, T first, clock stretching disabled (0x7866)
    if (!sendCmd(0x78, 0x66)) return false;
    delay(15);

    // 3. Read 6 bytes: T_MSB, T_LSB, T_CRC, RH_MSB, RH_LSB, RH_CRC
    uint8_t buf[6] = {0};
    size_t got = Wire.requestFrom(I2C_ADDR, static_cast<uint8_t>(6));
    if (got != 6) {
      sendCmd(0xB0, 0x98);
      return false;
    }
    for (int i = 0; i < 6; i++) {
      buf[i] = Wire.read();
    }

    // 4. Put SHTC3 back to low-power sleep (0xB098) to minimize self-heating
    sendCmd(0xB0, 0x98);

    // Verify CRC-8 (poly 0x31, init 0xFF)
    if (crc8(buf[0], buf[1]) != buf[2] || crc8(buf[3], buf[4]) != buf[5]) {
      return false;
    }

    uint16_t rawT = (static_cast<uint16_t>(buf[0]) << 8) | buf[1];
    uint16_t rawRH = (static_cast<uint16_t>(buf[3]) << 8) | buf[4];

    float tempC = -45.0f + 175.0f * (static_cast<float>(rawT) / 65535.0f);
    // Slight -1.5C compensation for PCB/ESP32-S3 warmth inside compact enclosure
    tempC -= 1.5f;
    outTempF = tempC * 1.8f + 32.0f;
    outHumidity = constrain(100.0f * (static_cast<float>(rawRH) / 65535.0f), 0.0f, 100.0f);
    return true;
  }

private:
  bool sendCmd(uint8_t msb, uint8_t lsb) {
    Wire.beginTransmission(I2C_ADDR);
    Wire.write(msb);
    Wire.write(lsb);
    return Wire.endTransmission() == 0;
  }

  static uint8_t crc8(uint8_t b0, uint8_t b1) {
    uint8_t crc = 0xFF;
    uint8_t data[2] = {b0, b1};
    for (int i = 0; i < 2; i++) {
      crc ^= data[i];
      for (int bit = 0; bit < 8; bit++) {
        crc = (crc & 0x80) ? static_cast<uint8_t>((crc << 1) ^ 0x31) : static_cast<uint8_t>(crc << 1);
      }
    }
    return crc;
  }

  bool ready_ = false;
};
