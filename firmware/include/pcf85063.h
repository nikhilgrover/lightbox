#pragma once
#include <Arduino.h>
#include <Wire.h>
#include <sys/time.h>
#include <time.h>

/**
 * Lightweight zero-dependency I2C driver for the onboard NXP PCF85063 hardware RTC
 * (7-bit address 0x51) on Waveshare ESP32-S3-RGB-Matrix (SKU 34422).
 *
 * Stores UTC in the RTC and applies ESP32 POSIX TZ rules in software so Daylight
 * Saving Time transitions never drift or double-shift.
 */
class Pcf85063Rtc {
public:
  static constexpr uint8_t I2C_ADDR = 0x51;

  bool begin() {
    Wire.beginTransmission(I2C_ADDR);
    if (Wire.endTransmission() != 0) {
      Serial.println("[RTC] PCF85063 not detected at 0x51");
      ready_ = false;
      return false;
    }
    ready_ = true;
    Serial.println("[RTC] PCF85063 detected at 0x51");
    return true;
  }

  bool isReady() const { return ready_; }
  bool isSynced() const { return synced_; }

  /**
   * Reads UTC time from PCF85063 and seeds ESP32 system clock on boot
   * (instant accurate clock even before Wi-Fi/NTP connects).
   */
  bool restoreSystemClock(const char* posixTz) {
    if (!ready_) return false;

    Wire.beginTransmission(I2C_ADDR);
    Wire.write(0x04); // Seconds register
    if (Wire.endTransmission(false) != 0) return false;

    if (Wire.requestFrom(I2C_ADDR, static_cast<uint8_t>(7)) != 7) return false;
    uint8_t raw[7];
    for (int i = 0; i < 7; i++) raw[i] = Wire.read();

    bool osFlag = (raw[0] & 0x80) != 0;
    int sec = bcdToDec(raw[0] & 0x7F);
    int min = bcdToDec(raw[1] & 0x7F);
    int hr = bcdToDec(raw[2] & 0x3F);
    int day = bcdToDec(raw[3] & 0x3F);
    int mon = bcdToDec(raw[5] & 0x1F);
    int yr = 2000 + bcdToDec(raw[6]);

    if (osFlag || yr < 2024 || yr > 2099 || mon < 1 || mon > 12 || day < 1 || day > 31) {
      Serial.printf("[RTC] PCF85063 needs NTP sync (OS=%d, yr=%d)\n", osFlag ? 1 : 0, yr);
      return false;
    }

    // Convert UTC broken-down time to epoch seconds temporarily with TZ=UTC0
    setenv("TZ", "UTC0", 1);
    tzset();
    struct tm t = {};
    t.tm_year = yr - 1900;
    t.tm_mon = mon - 1;
    t.tm_mday = day;
    t.tm_hour = hr;
    t.tm_min = min;
    t.tm_sec = sec;
    time_t epoch = mktime(&t);

    if (posixTz && strlen(posixTz) > 0) {
      setenv("TZ", posixTz, 1);
      tzset();
    }

    if (epoch < 1700000000L) return false;
    struct timeval tv = { .tv_sec = epoch, .tv_usec = 0 };
    settimeofday(&tv, nullptr);
    synced_ = true;
    Serial.printf("[RTC] Restored clock from PCF85063: %04d-%02d-%02d %02d:%02d:%02d UTC\n",
                  yr, mon, day, hr, min, sec);
    return true;
  }

  /**
   * Writes current NTP-disciplined UTC time into PCF85063 and clears OS flag.
   */
  bool syncFromSystemClock() {
    if (!ready_) return false;
    time_t now = time(nullptr);
    if (now < 1700000000L) return false;

    struct tm utc = {};
    gmtime_r(&now, &utc);
    int yr = utc.tm_year + 1900;
    if (yr < 2024 || yr > 2099) return false;

    // Ensure 24-hour mode & running clock in Control_1 (0x00 = 0x00)
    Wire.beginTransmission(I2C_ADDR);
    Wire.write(0x00);
    Wire.write(0x00);
    Wire.endTransmission();

    Wire.beginTransmission(I2C_ADDR);
    Wire.write(0x04);
    Wire.write(decToBcd(utc.tm_sec) & 0x7F); // Clear OS bit 7
    Wire.write(decToBcd(utc.tm_min));
    Wire.write(decToBcd(utc.tm_hour));
    Wire.write(decToBcd(utc.tm_mday));
    Wire.write(static_cast<uint8_t>(utc.tm_wday & 0x07));
    Wire.write(decToBcd(utc.tm_mon + 1));
    Wire.write(decToBcd(yr - 2000));
    if (Wire.endTransmission() != 0) return false;

    synced_ = true;
    Serial.printf("[RTC] Synced PCF85063 from NTP: %04d-%02d-%02d %02d:%02d:%02d UTC\n",
                  yr, utc.tm_mon + 1, utc.tm_mday, utc.tm_hour, utc.tm_min, utc.tm_sec);
    return true;
  }

private:
  static int bcdToDec(uint8_t b) { return ((b >> 4) * 10) + (b & 0x0F); }
  static uint8_t decToBcd(int d) { return static_cast<uint8_t>(((d / 10) << 4) | (d % 10)); }

  bool ready_ = false;
  bool synced_ = false;
};
