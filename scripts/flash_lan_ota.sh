#!/usr/bin/env bash
set -euo pipefail

# Fast wireless LAN OTA flash (~10s over home Wi-Fi) using ArduinoOTA.
# Usage: ./scripts/flash_lan_ota.sh [lightbox.local | 192.168.x.x]

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
TARGET_HOST="${1:-lightbox.local}"
SECRETS_FILE="$ROOT_DIR/firmware/include/secrets.h"

OTA_AUTH=""
if [[ -f "$SECRETS_FILE" ]]; then
  OTA_AUTH="$(sed -n 's/^#define[[:space:]]*DEVICE_API_KEY[[:space:]]*"\([^"]*\)".*/\1/p' "$SECRETS_FILE" | head -n 1)"
fi

echo "Flashing Lightbox wirelessly over LAN to $TARGET_HOST..."
if [[ -n "$OTA_AUTH" ]]; then
  PLATFORMIO_UPLOAD_FLAGS="--auth=$OTA_AUTH" \
    pio run -d "$ROOT_DIR/firmware" -e waveshare-esp32-s3-matrix-ota \
      --target upload \
      --upload-port "$TARGET_HOST"
else
  pio run -d "$ROOT_DIR/firmware" -e waveshare-esp32-s3-matrix-ota \
    --target upload \
    --upload-port "$TARGET_HOST"
fi
