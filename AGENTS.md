# Lightbox — Agent Context & Engineering Rules

## Overview
**Lightbox** (`github.com/nikhilgrover/lightbox`) is a standalone programmable **64×64 RGB LED art canvas** built to sit on a desk or hang on a wall. It syncs to Spotify music playing on an Amazon Echo Dot (via Spotify Connect metadata + on-device dual-mic 60 FPS FFT), renders generative ambient art (waves, aurora, plasma, lava, fireplace, rain, gradient, mosaic), displays customizable static/scrolling text signs, clock + room temperature, and live NYC MTA subway arrivals, and is controlled through a mobile-first Firebase PWA.

## Locked Hardware Stack (100% Standalone — Zero Raspberry Pi Dependency)
- **LED Matrix:** P3 64×64 HUB75 RGB LED Matrix (`192mm × 192mm`, 1/32 scan, ASIN `B0BWJD57BS`)
- **Controller:** Waveshare ESP32-S3 RGB Matrix Driver Board (`SKU 34422`, ASIN `B0GYDRPTV4`) — `ESP32-S3-N32R16` (32MB Flash, 16MB OPI PSRAM), onboard HUB75, dual mics + ES7210/ES8311, QMI8658 IMU, SHTC3 temp/humidity, PCF85063 RTC, speaker.
- **Power:** RasTech 27W `5.1V / 5A` USB-C GaN PSU (ASIN `B0CLV6WB4L`) into the board's dedicated matrix USB-C power port.
- **Diffuser & Frame:** PET LED diffusion film (ASIN `B0H14R2Q7M`) applied to the *inside* glass of an `8" × 8"` shadowbox frame.

## Repository Map
- `web/` — React 19 + TypeScript + Vite 6 + Tailwind CSS 4 mobile PWA + pixel-accurate `64×64` simulator (`src/engine/matrixRenderer.ts`, `pixelFont.ts`, `audioAnalyzer.ts`, `components/MatrixSimulator.tsx`, `PresetGrid.tsx`, `MusicPanel.tsx`, `TextPanel.tsx`, `CustomizerPanel.tsx`, `VoiceBar.tsx`).
- `functions/` — Firebase Cloud Functions (Node 20, TypeScript): `/api/deviceSync` (compact `<1.5KB` JSON aggregating Firestore config + Spotify + MTA in one ESP32 TLS call), `/api/spotify/exchange`, `/api/mta`, `/api/voice`.
- `firmware/` — PlatformIO ESP32-S3 C++ firmware (`include/board_pins.h`, `config_model.h`, `shaders.h`, `audio_dsp.h`, `wifi_portal.h`, `src/main.cpp`). Core 1 runs 60 FPS DMA HUB75 rendering; Core 0 runs Wi-Fi, `/api/deviceSync`, `BOOT` button reset check, and I2S FFT.
- `scripts/setup-secrets.mjs` — Interactive wizard generating gitignored `web/.env`, `functions/.env`, `firmware/include/secrets.h`, and optional `gh secret set` sync.
- `.github/workflows/ci-deploy.yml` — CI builds `web`, `functions`, and dry-run compiles `firmware` (using `secrets.example.h`); auto-deploys Firebase when `FIREBASE_SERVICE_ACCOUNT` secret is set.

## Key Commands
- Web simulator dev: `npm --prefix web run dev` (http://localhost:5175, proxies `/mta-feed` to MTA GTFS-RT)
- Build checks: `npm --prefix web run build` and `npm --prefix functions run build`
- Secrets setup: `node scripts/setup-secrets.mjs`
- Flash hardware: `cd firmware && pio run --target upload`

## Architectural Rules & Gotchas
1. **Shared Schema Contract:** Any new mode or config field added to `web/src/types/lightbox.ts` MUST stay synced with `firmware/include/config_model.h`, `firmware/src/main.cpp`, and `firmware/include/shaders.h`.
2. **Plug-and-Play Wi-Fi:** Keep Wi-Fi credentials optional in `secrets.h`. On first boot or unreachable router (15s), `wifi_portal.h` launches the `Lightbox-Setup` captive portal (`192.168.4.1`) and saves Wi-Fi + sync URL + API key in ESP32 NVS flash. Holding `BOOT` (`GPIO 0`) for 5s wipes saved Wi-Fi.
3. **Power Safety Cap:** Keep `MAX_SAFE_BRIGHTNESS=185` in `firmware/platformio.ini` so current draw stays safely within the 27W USB-C PSU envelope.
4. **Hardware Bring-Up Check:** Before first hardware power-on, verify `firmware/include/board_pins.h` GPIO assignments against the printed Waveshare `34422` Wiki revision schematic.
5. **Secrets Hygiene:** Never commit `web/.env`, `functions/.env`, or `firmware/include/secrets.h`. Spotify OAuth refresh tokens live exclusively in Firestore `devices/{id}/secrets/spotify` (`allow read, write: if false` in `firestore.rules`).

## Current Status & Next Steps
- **Completed:** Full monorepo scaffolding, 64×64 simulator PWA (8 art patterns, 5 music visualizers, static/scrolling custom text sign, clock, live MTA, voice bar, Live Mic FFT), Firebase Functions, CI/CD workflow, and ESP32-S3 firmware with WiFiManager captive portal.
- **Pending (once ordered hardware arrives):** Verify `34422` GPIO pinout, create/link Firebase project (`.firebaserc`), run `node scripts/setup-secrets.mjs`, deploy Firebase Hosting + Functions, flash ESP32-S3, and tune ES7210 I2S mic gain + ESP-SR offline wake-word commands.
