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

## ☁️ Deploying to Firebase (Hosting + Firestore + Functions)

1. Create a Firebase project (or run `npx firebase use --add`).
2. Copy `web/.env.example` → `web/.env` and fill in your Firebase web config (plus optional `VITE_SPOTIFY_CLIENT_ID`).
3. Add your wife's email to `firestore.rules`.
4. Build & deploy:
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
