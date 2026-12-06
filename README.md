# ✨ Lightbox — 64×64 Smart LED Art Canvas

A standalone, programmable **64×64 RGB LED art piece** designed to sit on a desk or hang on a wall—featuring **Spotify + Echo Dot music sync**, customizable **generative wave & ambient art**, **digital/analog clock**, **live NYC MTA subway arrivals**, **voice control**, and a **mobile-first Firebase PWA controller**.

---

## 🧱 Hardware Stack (100% Standalone — Zero Raspberry Pi Needed)

| Component | Part | Role |
| :--- | :--- | :--- |
| **LED Matrix** | P3 `64 × 64` HUB75 RGB LED Matrix (`192mm × 192mm` / `7.5" × 7.5"`, ASIN `B0BWJD57BS`) | 4,096 RGB LEDs, 1/32 scan |
| **Controller** | Waveshare ESP32-S3 RGB Matrix Driver Board (`SKU 34422`, ASIN `B0GYDRPTV4`) | Dual-core 240MHz, 32MB Flash, 16MB PSRAM, HUB75 port, dual mics + ES7210/ES8311, IMU, SHTC3 temp, RTC |
| **Power Supply** | RasTech 27W `5.1V / 5A` USB-C GaN PSU (ASIN `B0CLV6WB4L`) | Single clean USB-C cable powering board + matrix |
| **Diffuser & Frame** | `8.2" × 11.8"` PET LED Diffusion Film (ASIN `B0H14R2Q7M`) + `8" × 8"` shadowbox frame | Applied to the inside of the frame's clear glass/acrylic |

---

## 📁 Monorepo Architecture

```
lightbox/
├── firebase.json            # Firebase Hosting, Firestore rules, and Functions rewrites
├── firestore.rules          # Household email allowlist + private Spotify token protection
├── web/                     # React 19 + TypeScript + Tailwind PWA + Live 64×64 Simulator
├── functions/               # Firebase Cloud Functions (Node 20): /api/deviceSync, /api/mta, /api/voice
└── firmware/                # PlatformIO ESP32-S3 firmware (Core 1: 60 FPS DMA, Core 0: Wi-Fi + I2S FFT)
```

---

## 🚀 Start Testing Immediately (Before Hardware Arrives!)

You can test every art mode, live room-mic Echo Dot FFT reactivity, Spotify album palette sync, live NYC MTA arrivals, and voice commands right in your browser today:

```bash
cd web
npm install
npm run dev
```

Open **http://localhost:5175**:
- **Test Echo Dot Music Sync right now:** Open the **Music & Echo** tab → click **Live Mic** while playing music on your Echo Dot, or use **Demo Beat** for instant previewing.
- **Preview the diffuser look:** Switch between **Diffuser Film**, **Smoked Glass**, and **Raw P3 LEDs** right under the simulated `8" × 8"` shadowbox frame.
- **Test Voice Control:** Click the mic icon or tap example voice commands like *"Warm sunset waves at 40%"* or *"Show subway"*.

---

## 🔐 Secrets & Forking / Replication Guide

Zero personal credentials are committed to this repository—anyone forking **Lightbox** can configure their own instance cleanly in 2 minutes using the interactive wizard:

```bash
node scripts/setup-secrets.mjs
```

### Where Each Secret Lives (and Why)

| Secret | Stored In | Used By | Required? |
| :--- | :--- | :--- | :--- |
| `SPOTIFY_CLIENT_ID` | GitHub Secrets + `web/.env` + `functions/.env` | Spotify OAuth (PWA + Functions) | Yes (for Spotify/Echo Dot) |
| `SPOTIFY_CLIENT_SECRET` | GitHub Secrets + `functions/.env` *(server-only!)* | Cloud Functions token refresh | Yes (for standalone ESP32 Spotify sync) |
| `LIGHTBOX_DEVICE_KEY` | GitHub Secrets + `functions/.env` + `firmware/include/secrets.h` | Authenticates your ESP32 to `/api/deviceSync` | Recommended |
| `VITE_FIREBASE_*` | GitHub Secrets + `web/.env` | Firebase Hosting PWA & Firestore | Yes (for cloud sync) |
| `FIREBASE_SERVICE_ACCOUNT` | GitHub Secrets only | Auto-deploy from `.github/workflows/ci-deploy.yml` | Optional (CI deploy) |
| `GEMINI_API_KEY` | GitHub Secrets + `functions/.env` *(server-only!)* | Freeform AI voice moods | Optional |
| `WIFI_SSID` / `WIFI_PASSWORD` | **ESP32 NVS Flash** via `Lightbox-Setup` captive portal *(optional fallback in `secrets.h`)* | Connects Lightbox to any 2.4 GHz Wi-Fi | Optional in code (set via phone!) |

> **Plug-and-Play Wi-Fi (Move Houses Without Re-Flashing):** Leave Wi-Fi blank in `secrets.h`. On first boot—or whenever your saved router isn't found within 15 seconds—Lightbox shows **`WIFI SETUP`** on the LED display and broadcasts a **`Lightbox-Setup`** Wi-Fi network (`192.168.4.1`). Join from any phone, pick the new 2.4 GHz Wi-Fi (and optionally update your Firebase Sync URL / Device API Key), and tap Save—saved permanently in ESP32 NVS flash. Hold the board's `BOOT` button (`GPIO 0`) for 5 seconds at any time to clear saved Wi-Fi and re-open setup mode.

### One-Time Spotify Dashboard Setup
1. Open [developer.spotify.com/dashboard](https://developer.spotify.com/dashboard) → **Create app**.
2. Add Redirect URIs:
   - `http://localhost:5175/` (for local simulator testing)
   - `https://<your-firebase-project>.web.app/` (for live Firebase PWA)
3. Copy the **Client ID** and **Client Secret** into `node scripts/setup-secrets.mjs`.
4. Once deployed, tap **Link Spotify** in the PWA once—your refresh token is saved privately in Firestore (`devices/{id}/secrets/spotify`, locked down by `firestore.rules`) so your ESP32-S3 tracks Echo Dot playback 24/7 even when the PWA is closed.

---

## ☁️ Deploying to Firebase (Hosting + Firestore + Functions)

1. Create a Firebase project and link it (`npx firebase use --add`), or configure `FIREBASE_SERVICE_ACCOUNT` in GitHub Secrets for automatic CI/CD deploys on every push to `main`.
2. Add your household emails to `firestore.rules`.
3. Build & deploy manually anytime:
   ```bash
   cd web && npm run build
   cd ../functions && npm install && npm run build
   cd .. && npx firebase deploy
   ```

---

## ⚡ Flashing the Waveshare ESP32-S3 Board (When Hardware Arrives)

1. Verify GPIO pins in [`firmware/include/board_pins.h`](firmware/include/board_pins.h) against the Waveshare `34422` Wiki revision sheet.
2. Copy `firmware/include/secrets.example.h` → `firmware/include/secrets.h` with your home Wi-Fi credentials and deployed `/api/deviceSync` URL.
3. Connect the Waveshare board via its USB-C data port and flash with PlatformIO:
   ```bash
   cd firmware
   pio run --target upload
   ```
4. Apply the trimmed diffusion film (`B0H14R2Q7M`) to the inside face of your `8" × 8"` shadowbox glass, mount the `7.5" × 7.5"` panel behind a thin `0.25"` matte-black border, and plug in the 27W USB-C power brick!
