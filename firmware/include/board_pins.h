#pragma once

/**
 * Pin definitions for Waveshare ESP32-S3 RGB Matrix Driver Board (SKU 34422 / B0GYDRPTV4).
 *
 * IMPORTANT: Before first power-on, double-check the HUB75 / I2S / I2C GPIO numbers
 * against the schematic printed on your board's Waveshare Wiki revision page, as
 * Waveshare occasionally updates GPIO routing between hardware revisions.
 */

// HUB75 64x64 (1/32 Scan, 5 address lines A-E)
#define HUB75_R1_PIN   42
#define HUB75_G1_PIN   41
#define HUB75_B1_PIN   40
#define HUB75_R2_PIN   38
#define HUB75_G2_PIN   39
#define HUB75_B2_PIN   37

#define HUB75_A_PIN    45
#define HUB75_B_PIN    36
#define HUB75_C_PIN    48
#define HUB75_D_PIN    35
#define HUB75_E_PIN    21

#define HUB75_LAT_PIN  47
#define HUB75_OE_PIN   14
#define HUB75_CLK_PIN  2

// Shared I2C Bus (ES7210, ES8311, QMI8658 6-axis IMU, SHTC3 Temp/Humidity, PCF85063 RTC)
#define I2C_SDA_PIN    8
#define I2C_SCL_PIN    9

// I2S Audio Bus (ES7210 Dual Mic Array + ES8311 Audio Codec)
#define I2S_MCLK_PIN   16
#define I2S_BCLK_PIN   17
#define I2S_WS_PIN     18
#define I2S_DIN_PIN    15
#define I2S_DOUT_PIN   7
