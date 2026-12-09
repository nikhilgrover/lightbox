#pragma once

/**
 * Official verified GPIO pin definitions for Waveshare ESP32-S3 RGB Matrix Driver Board
 * (SKU 34422 / ASIN B0GYDRPTV4, ESP32-S3-N32R16, 32MB Flash + 16MB OPI PSRAM).
 *
 * Verified against Waveshare schematic & ESP32-HUB75-MatrixPanel-DMA struct order
 * (R1, G1, B1, R2, G2, B2, A, B, C, D, E, LAT, OE, CLK).
 */

// HUB75 64x64 (1/32 Scan, 5 address lines A-E)
#define HUB75_R1_PIN   4
#define HUB75_G1_PIN   5
#define HUB75_B1_PIN   6
#define HUB75_R2_PIN   7
#define HUB75_G2_PIN   15
#define HUB75_B2_PIN   16

#define HUB75_A_PIN    18
#define HUB75_B_PIN    8
#define HUB75_C_PIN    3
#define HUB75_D_PIN    42
#define HUB75_E_PIN    9

#define HUB75_LAT_PIN  40
#define HUB75_OE_PIN   2
#define HUB75_CLK_PIN  41

// Shared I2C Bus (QMI8658 6-axis IMU, PCF85063 RTC, SHTC3 Temp/Humidity, ES7210/ES8311)
#define I2C_SDA_PIN    47
#define I2C_SCL_PIN    48

// I2S Audio Bus (ES7210 Dual Mic ADC + ES8311 Codec)
#define I2S_MCLK_PIN   12
#define I2S_BCLK_PIN   43
#define I2S_WS_PIN     38
#define I2S_DIN_PIN    39
#define I2S_DOUT_PIN   -1
