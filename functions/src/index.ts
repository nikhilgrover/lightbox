import * as admin from 'firebase-admin';
import { onRequest } from 'firebase-functions/v2/https';
import { getCompactMtaArrivals } from './mta';
import { getCompactWeather } from './weather';
import {
  disconnectSpotify,
  exchangeSpotifyCode,
  getLinkedSpotifyAccounts,
  getSpotifyAlbumArtRgb565,
  getSpotifyPlayback,
  isSpotifyServerConfigured,
} from './spotify';
import { interpretVoiceTranscript } from './voice';

admin.initializeApp();

/**
 * Single compact sync endpoint for the standalone Waveshare ESP32-S3 controller.
 * Returns <1.5KB JSON combining Firestore config + live Spotify state + next 4 MTA trains
 * in one TLS roundtrip (zero Raspberry Pi 4 dependency).
 */
export const deviceSync = onRequest({ cors: true }, async (req, res) => {
  try {
    const deviceId = String(req.query.deviceId || 'living-room-lightbox');
    const apiKey = String(req.query.key || req.headers['x-device-key'] || '');
    const expectedKey = process.env.LIGHTBOX_DEVICE_KEY;

    if (expectedKey && apiKey !== expectedKey) {
      res.status(401).json({ error: 'Unauthorized device key' });
      return;
    }

    const docRef = admin.firestore().doc(`devices/${deviceId}`);
    const docSnap = await docRef.get();
    const config = docSnap.exists
      ? (docSnap.data() as Record<string, unknown>)
      : {
          power: true,
          mode: 'art',
          artPattern: 'waves',
          brightness: 65,
          speed: 1.0,
          scale: 1.0,
          palette: ['#03256c', '#06b6d4', '#a5f3fc'],
        };

    // Track reported firmware version, LAN IP, and onboard sensors (SHTC3 / PCF85063 / QMI8658)
    const reportedFw = typeof req.query.fw === 'string' ? req.query.fw.slice(0, 24) : '';
    const reportedIp = typeof req.query.ip === 'string' ? req.query.ip.slice(0, 32) : '';
    const reportedTemp = req.query.temp !== undefined ? Number(req.query.temp) : NaN;
    const reportedHum = req.query.hum !== undefined ? Number(req.query.hum) : NaN;
    const reportedRtc = typeof req.query.rtc === 'string' ? req.query.rtc === '1' : undefined;
    const reportedRot = req.query.rot !== undefined ? Number(req.query.rot) : NaN;
    const reportedImu = typeof req.query.imu === 'string' ? req.query.imu.slice(0, 32) : '';
    const reportedOtaErr = typeof req.query.otaErr === 'string' ? req.query.otaErr.slice(0, 64) : '';

    const prevStatus = (config.deviceStatus as {
      fwVersion?: string;
      localIp?: string;
      lastSeen?: number;
      rotationDeg?: number;
      otaError?: string;
    }) || {};
    const otaReq = config.otaRequest as
      | { targetVersion?: string; url?: string; sha256?: string; requestedAt?: number }
      | undefined;

    const nowMs = Date.now();
    const otaCompleted = Boolean(reportedFw && otaReq?.targetVersion && reportedFw === otaReq.targetVersion);
    const shouldWriteStatus =
      Boolean(reportedFw || reportedIp) &&
      (otaCompleted ||
        reportedFw !== prevStatus.fwVersion ||
        reportedIp !== prevStatus.localIp ||
        reportedOtaErr !== (prevStatus.otaError || '') ||
        (Number.isFinite(reportedRot) && reportedRot !== prevStatus.rotationDeg) ||
        nowMs - (prevStatus.lastSeen || 0) >= 30_000);

    if (shouldWriteStatus) {
      const statusUpdate: Record<string, unknown> = {
        deviceStatus: {
          fwVersion: reportedFw || prevStatus.fwVersion || 'unknown',
          localIp: reportedIp || prevStatus.localIp || '',
          ...(Number.isFinite(reportedTemp) ? { indoorTempF: reportedTemp } : {}),
          ...(Number.isFinite(reportedHum) ? { indoorHumidity: reportedHum } : {}),
          ...(reportedRtc !== undefined ? { rtcSynced: reportedRtc } : {}),
          ...(Number.isFinite(reportedRot) ? { rotationDeg: reportedRot } : {}),
          ...(reportedImu ? { imuVector: reportedImu } : {}),
          ...(reportedOtaErr ? { otaError: reportedOtaErr } : {}),
          lastSeen: nowMs,
        },
      };
      if (otaCompleted) {
        statusUpdate.otaRequest = admin.firestore.FieldValue.delete();
      }
      docRef.set(statusUpdate, { merge: true }).catch(() => {});
    }

    const ota =
      !otaCompleted &&
      otaReq?.targetVersion &&
      otaReq?.url &&
      otaReq.url.startsWith('https://') &&
      otaReq.targetVersion !== reportedFw
        ? {
            version: otaReq.targetVersion,
            url: otaReq.url,
            sha256: otaReq.sha256 || '',
          }
        : null;

    const mtaCfg = (config.mta as {
      stopIds?: string[];
      routes?: string[];
      direction?: 'N' | 'S' | 'BOTH';
    }) || {
      stopIds: ['235', 'D24', 'R31'],
      routes: ['2', '3', '4', '5', 'B', 'D', 'N', 'Q', 'R'],
      direction: 'N',
    };

    const weatherCfg = (config.weather as {
      lat?: number;
      lon?: number;
      label?: string;
    }) || {
      lat: 40.6845,
      lon: -73.9779,
      label: 'BROOKLYN',
    };

    const [spotify, mta, weather] = await Promise.all([
      getSpotifyPlayback(deviceId).catch(() => null),
      getCompactMtaArrivals(
        mtaCfg.stopIds || ['235', 'D24', 'R31'],
        mtaCfg.routes || ['2', '3', '4', '5', 'B', 'D', 'N', 'Q', 'R'],
        mtaCfg.direction || 'N',
        4
      ).catch(() => []),
      getCompactWeather(
        weatherCfg.lat ?? 40.6845,
        weatherCfg.lon ?? -73.9779,
        weatherCfg.label || 'BROOKLYN'
      ).catch(() => null),
    ]);

    res.json({
      ts: nowMs,
      config,
      spotify,
      mta,
      ...(weather ? { weather } : {}),
      ...(ota ? { ota } : {}),
    });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

/**
 * Dedicated MTA GTFS-RT JSON endpoint (can also be called directly by the PWA).
 */
export const mtaArrivals = onRequest({ cors: true }, async (req, res) => {
  try {
    const stops = String(req.query.stops || '235,D24,R31').split(',');
    const routes = String(req.query.routes || '2,3,4,5,B,D,N,Q,R').split(',');
    const dir = (String(req.query.dir || 'N') as 'N' | 'S' | 'BOTH');
    const arrivals = await getCompactMtaArrivals(stops, routes, dir, 6);
    res.json({ arrivals, fetchedAt: Date.now() });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

/**
 * Speaker-agnostic Spotify OAuth & status endpoint for Lightbox:
 * - GET: returns whether Spotify is linked + live currently playing track (no secrets exposed)
 * - POST: exchanges Spotify OAuth PKCE code and stores refresh token securely in Firestore
 * - DELETE: unlinks Spotify from this Lightbox
 */
export const spotifyExchange = onRequest({ cors: true }, async (req, res) => {
  try {
    const deviceId = String(
      req.query.deviceId || (req.body as { deviceId?: string })?.deviceId || 'living-room-lightbox'
    );

    if (req.method === 'GET') {
      const configured = isSpotifyServerConfigured();
      const accounts = configured ? await getLinkedSpotifyAccounts(deviceId) : [];
      const connected = accounts.length > 0;
      const track = connected ? await getSpotifyPlayback(deviceId).catch(() => null) : null;
      res.json({ configured, connected, accounts, track });
      return;
    }

    if (req.method === 'DELETE') {
      const accountId =
        typeof req.query.accountId === 'string' && req.query.accountId.trim()
          ? req.query.accountId.trim()
          : undefined;
      const accounts = await disconnectSpotify(deviceId, accountId);
      res.json({ ok: true, connected: accounts.length > 0, accounts });
      return;
    }

    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }
    const {
      code,
      redirectUri,
      codeVerifier,
    } = (req.body || {}) as {
      code?: string;
      redirectUri?: string;
      codeVerifier?: string;
    };

    if (!code || !redirectUri) {
      res.status(400).json({ error: 'Missing code or redirectUri' });
      return;
    }

    const result = await exchangeSpotifyCode(deviceId, code, redirectUri, codeVerifier);
    if (!result.ok) {
      res.status(400).json(result);
      return;
    }
    res.json({
      ok: true,
      connected: true,
      account: result.account,
      accounts: result.accounts ?? [],
    });
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

/**
 * Returns raw 64x64 RGB565 (8,192 bytes) of the currently playing Spotify track's album art
 * so the ESP32-S3 can draw full-color cover art directly with zero JPEG decoding on the MCU.
 */
export const albumArt = onRequest({ cors: true }, async (req, res) => {
  try {
    const deviceId = String(req.query.deviceId || 'living-room-lightbox');
    const apiKey = String(req.query.key || req.headers['x-device-key'] || '');
    const expectedKey = process.env.LIGHTBOX_DEVICE_KEY;

    if (expectedKey && apiKey !== expectedKey) {
      res.status(401).json({ error: 'Unauthorized device key' });
      return;
    }

    const buf = await getSpotifyAlbumArtRgb565(deviceId);
    if (!buf) {
      res.status(204).end();
      return;
    }

    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).send(buf);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

/**
 * Voice command endpoint for natural-language requests from ESP32-S3 or web PWA.
 */
export const voiceIntent = onRequest({ cors: true }, async (req, res) => {
  try {
    const { transcript = '', deviceId = 'living-room-lightbox' } = (req.body || {}) as {
      transcript?: string;
      deviceId?: string;
    };
    const result = await interpretVoiceTranscript(transcript);

    await admin
      .firestore()
      .doc(`devices/${deviceId}`)
      .set({ ...result.patch, updatedAt: Date.now() }, { merge: true });

    res.json(result);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});
