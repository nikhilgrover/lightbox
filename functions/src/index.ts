import * as admin from 'firebase-admin';
import { onRequest } from 'firebase-functions/v2/https';
import { getCompactMtaArrivals } from './mta';
import { exchangeSpotifyCode, getSpotifyPlayback } from './spotify';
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

    const docSnap = await admin.firestore().doc(`devices/${deviceId}`).get();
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

    const mtaCfg = (config.mta as {
      stopIds?: string[];
      routes?: string[];
      direction?: 'N' | 'S' | 'BOTH';
    }) || {
      stopIds: ['235', 'D24', 'R31'],
      routes: ['2', '3', '4', '5', 'B', 'D', 'N', 'Q', 'R'],
      direction: 'N',
    };

    const [spotify, mta] = await Promise.all([
      getSpotifyPlayback(deviceId).catch(() => null),
      getCompactMtaArrivals(
        mtaCfg.stopIds || ['235', 'D24', 'R31'],
        mtaCfg.routes || ['2', '3', '4', '5', 'B', 'D', 'N', 'Q', 'R'],
        mtaCfg.direction || 'N',
        4
      ).catch(() => []),
    ]);

    res.json({
      ts: Date.now(),
      config,
      spotify,
      mta,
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
 * Exchanges a Spotify OAuth PKCE / Auth Code and stores the refresh token securely in
 * Firestore (`devices/{id}/secrets/spotify`, readable only by Cloud Functions) so the
 * standalone ESP32-S3 stays synced to Echo Dot playback even when the PWA is closed.
 */
export const spotifyExchange = onRequest({ cors: true }, async (req, res) => {
  try {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }
    const {
      deviceId = 'living-room-lightbox',
      code,
      redirectUri,
      codeVerifier,
    } = (req.body || {}) as {
      deviceId?: string;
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
    res.json({ ok: true });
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
