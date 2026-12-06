#pragma once

// Copy this file to firmware/include/secrets.h (gitignored) before flashing.

#define WIFI_SSID           "YOUR_HOME_WIFI_SSID"
#define WIFI_PASSWORD       "YOUR_HOME_WIFI_PASSWORD"

// Firebase Hosting URL (routes /api/deviceSync to your Cloud Function)
#define DEVICE_SYNC_URL     "https://YOUR-FIREBASE-PROJECT.web.app/api/deviceSync?deviceId=living-room-lightbox"
#define DEVICE_API_KEY      "OPTIONAL_SHARED_SECRET"

// US Eastern Time (NYC) POSIX TZ string with automatic Daylight Saving Time
#define POSIX_TZ            "EST5EDT,M3.2.0,M11.1.0"
