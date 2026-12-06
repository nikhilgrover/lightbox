#pragma once

// Optional compile-time defaults (copy to firmware/include/secrets.h before flashing).
//
// PLUG-AND-PLAY WI-FI: You can leave WIFI_SSID / WIFI_PASSWORD blank!
// On first boot (or whenever moving to a new Wi-Fi network), Lightbox automatically
// broadcasts a `Lightbox-Setup` captive portal hotspot so you can pick the new network
// from your phone—credentials persist in ESP32 NVS flash across reboots.

#define WIFI_SSID           ""
#define WIFI_PASSWORD       ""

// Firebase Hosting URL (routes /api/deviceSync to your Cloud Function; also editable in portal)
#define DEVICE_SYNC_URL     "https://YOUR-FIREBASE-PROJECT.web.app/api/deviceSync?deviceId=living-room-lightbox"
#define DEVICE_API_KEY      "OPTIONAL_SHARED_SECRET"

// US Eastern Time (NYC) POSIX TZ string with automatic Daylight Saving Time
#define POSIX_TZ            "EST5EDT,M3.2.0,M11.1.0"
