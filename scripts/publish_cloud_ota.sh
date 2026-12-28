#!/usr/bin/env bash
set -euo pipefail

# Builds ESP32-S3 firmware.bin, computes SHA-256, writes web/public/firmware/manifest.json,
# rebuilds the PWA, and deploys Firebase Hosting so Lightbox can pull the update remotely.
# Usage: ./scripts/publish_cloud_ota.sh ["Optional release notes"]

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
NOTES="${1:-Lightbox firmware update}"
INI_FILE="$ROOT_DIR/firmware/platformio.ini"
BIN_SRC="$ROOT_DIR/firmware/.pio/build/waveshare-esp32-s3-matrix/firmware.bin"
FW_OUT_DIR="$ROOT_DIR/web/public/firmware"

VERSION="$(sed -n 's/.*-DLIGHTBOX_FW_VERSION=\\"\([^\\]*\)\\".*/\1/p' "$INI_FILE" | head -n 1)"
if [[ -z "$VERSION" ]]; then
  echo "ERROR: Could not read LIGHTBOX_FW_VERSION from firmware/platformio.ini" >&2
  exit 1
fi

echo "==> Building Lightbox firmware v$VERSION..."
pio run -d "$ROOT_DIR/firmware" -e waveshare-esp32-s3-matrix

mkdir -p "$FW_OUT_DIR"
cp "$BIN_SRC" "$FW_OUT_DIR/latest.bin"

SHA256="$(shasum -a 256 "$FW_OUT_DIR/latest.bin" | awk '{print $1}')"
SIZE="$(wc -c < "$FW_OUT_DIR/latest.bin" | tr -d ' ')"
HOSTING_URL="https://nikhil-lightbox.web.app/firmware/latest.bin?v=$VERSION"

cat > "$FW_OUT_DIR/manifest.json" <<EOF
{
  "version": "$VERSION",
  "url": "$HOSTING_URL",
  "size": $SIZE,
  "sha256": "$SHA256",
  "notes": "$NOTES",
  "publishedAt": "$(date -u +"%Y-%m-%dT%H:%M:%SZ")"
}
EOF

echo "==> Manifest written (v$VERSION, $SIZE bytes, sha256=${SHA256:0:12}...)"
echo "==> Building web PWA & deploying Firebase Hosting..."
npm --prefix "$ROOT_DIR/web" run build

FIREBASE_BIN="${FIREBASE_BIN:-/Users/nikhil/workspace/portfolio/node_modules/.bin/firebase}"
"$FIREBASE_BIN" deploy --only hosting --project nikhil-lightbox --config "$ROOT_DIR/firebase.json"

echo "==> Cloud OTA v$VERSION is live! Click 'Install Cloud OTA Update' in https://nikhil-lightbox.web.app -> Customize."
