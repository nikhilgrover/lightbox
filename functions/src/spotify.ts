import * as admin from 'firebase-admin';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const jpeg = require('jpeg-js') as {
  decode: (data: Uint8Array, opts?: { useTArray?: boolean }) => {
    width: number;
    height: number;
    data: Uint8Array;
  };
};

export interface CompactSpotifyState {
  isPlaying: boolean;
  trackId: string;
  title: string;
  artist: string;
  album: string;
  deviceName: string;
  albumArtUrl?: string;
  palette?: [string, string, string];
}

interface SpotifySecretDoc {
  refreshToken: string;
  accessToken?: string;
  expiresAt?: number;
  authMode?: 'pkce' | 'confidential';
}

const paletteCache = new Map<string, [string, string, string]>();
const artRgb565Cache = new Map<string, Buffer>();

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function saturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

/**
 * Decodes a tiny Spotify 64x64 JPEG album cover and extracts 3 LED-friendly colors:
 * [deepBackground, vibrantMidtone, brightHighlight], cached by image URL.
 */
async function extractPaletteFromJpegUrl(
  url: string
): Promise<[string, string, string] | undefined> {
  if (paletteCache.has(url)) return paletteCache.get(url);

  try {
    const res = await fetch(url);
    if (!res.ok) return undefined;
    const buf = new Uint8Array(await res.arrayBuffer());
    const decoded = jpeg.decode(buf, { useTArray: true });
    const data = decoded.data;

    let bestVibrant = { score: -1, r: 6, g: 182, b: 212 };
    let bestHighlight = { score: -1, r: 165, g: 243, b: 252 };
    let darkR = 0;
    let darkG = 0;
    let darkB = 0;
    let darkCount = 0;

    // Sample every 2nd pixel (still ~1000+ samples on 64x64)
    for (let i = 0; i < data.length; i += 8) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      const sat = saturation(r, g, b);

      if (lum < 0.35) {
        darkR += r;
        darkG += g;
        darkB += b;
        darkCount++;
      }

      const vibrantScore = sat * (1 - Math.abs(lum - 0.52));
      if (vibrantScore > bestVibrant.score) {
        bestVibrant = { score: vibrantScore, r, g, b };
      }

      const highlightScore = lum * 0.65 + sat * 0.55;
      if (highlightScore > bestHighlight.score) {
        bestHighlight = { score: highlightScore, r, g, b };
      }
    }

    // Lift dark/moody album covers so LED matrix waves & EQ bars always stay vivid
    const liftToMinPeak = (r: number, g: number, b: number, minPeak: number): [number, number, number] => {
      const peak = Math.max(r, g, b);
      if (peak < 18) {
        // Near-black cover fallback: tasteful warm-cyan LED accent
        return minPeak > 190 ? [251, 191, 36] : [56, 189, 248];
      }
      if (peak >= minPeak) return [r, g, b];
      const scale = minPeak / peak;
      return [
        Math.min(255, r * scale),
        Math.min(255, g * scale),
        Math.min(255, b * scale),
      ];
    };

    const [midR, midG, midB] = liftToMinPeak(bestVibrant.r, bestVibrant.g, bestVibrant.b, 165);
    const [hiR, hiG, hiB] = liftToMinPeak(bestHighlight.r, bestHighlight.g, bestHighlight.b, 235);

    const bgR = darkCount > 0 ? (darkR / darkCount) * 0.65 : midR * 0.18;
    const bgG = darkCount > 0 ? (darkG / darkCount) * 0.65 : midG * 0.18;
    const bgB = darkCount > 0 ? (darkB / darkCount) * 0.65 : midB * 0.18;

    const palette: [string, string, string] = [
      rgbToHex(bgR, bgG, bgB),
      rgbToHex(midR, midG, midB),
      rgbToHex(hiR, hiG, hiB),
    ];

    if (paletteCache.size >= 100) {
      const firstKey = paletteCache.keys().next().value;
      if (firstKey) paletteCache.delete(firstKey);
    }
    paletteCache.set(url, palette);
    return palette;
  } catch {
    return undefined;
  }
}

export function isSpotifyServerConfigured(): boolean {
  return Boolean(process.env.SPOTIFY_CLIENT_ID);
}

export async function isSpotifyLinked(deviceId: string): Promise<boolean> {
  const snap = await admin
    .firestore()
    .doc(`devices/${deviceId}/secrets/spotify`)
    .get();
  if (!snap.exists) return false;
  const data = snap.data() as SpotifySecretDoc | undefined;
  return Boolean(data?.refreshToken || data?.accessToken);
}

export async function disconnectSpotify(deviceId: string): Promise<void> {
  await admin
    .firestore()
    .doc(`devices/${deviceId}/secrets/spotify`)
    .delete();
}

async function refreshAccessToken(
  clientId: string,
  clientSecret: string | undefined,
  refreshToken: string,
  preferPkce: boolean
): Promise<{ access_token: string; expires_in: number; refresh_token?: string } | null> {
  const attempt = async (usePkce: boolean) => {
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
    });
    const headers: Record<string, string> = {
      'Content-Type': 'application/x-www-form-urlencoded',
    };
    if (usePkce || !clientSecret) {
      body.set('client_id', clientId);
    } else {
      headers.Authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`;
    }
    const res = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers,
      body,
    });
    if (!res.ok) return null;
    return (await res.json()) as {
      access_token: string;
      expires_in: number;
      refresh_token?: string;
    };
  };

  const first = await attempt(preferPkce);
  if (first) return first;
  if (clientSecret) {
    return attempt(!preferPkce);
  }
  return null;
}

async function getValidAccessToken(deviceId: string): Promise<string | null> {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId) return null;

  const ref = admin.firestore().doc(`devices/${deviceId}/secrets/spotify`);
  const snap = await ref.get();
  if (!snap.exists) return null;

  const data = snap.data() as SpotifySecretDoc;
  if (data.accessToken && data.expiresAt && data.expiresAt > Date.now() + 60_000) {
    return data.accessToken;
  }

  if (!data.refreshToken) return null;

  const json = await refreshAccessToken(
    clientId,
    clientSecret,
    data.refreshToken,
    data.authMode !== 'confidential'
  );
  if (!json) return null;

  await ref.set(
    {
      accessToken: json.access_token,
      expiresAt: Date.now() + json.expires_in * 1000,
      ...(json.refresh_token ? { refreshToken: json.refresh_token } : {}),
    },
    { merge: true }
  );

  return json.access_token;
}

export async function exchangeSpotifyCode(
  deviceId: string,
  code: string,
  redirectUri: string,
  codeVerifier?: string
): Promise<{ ok: boolean; error?: string }> {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId) {
    return { ok: false, error: 'SPOTIFY_CLIENT_ID is not configured on Functions.' };
  }

  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    client_id: clientId,
  });

  const headers: Record<string, string> = {
    'Content-Type': 'application/x-www-form-urlencoded',
  };

  if (codeVerifier) {
    body.set('code_verifier', codeVerifier);
  } else if (clientSecret) {
    headers.Authorization = `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`;
  }

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers,
    body,
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    return {
      ok: false,
      error: `Spotify token exchange failed (HTTP ${res.status})${detail ? `: ${detail.slice(0, 120)}` : ''}`,
    };
  }

  const json = (await res.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in: number;
  };

  await admin
    .firestore()
    .doc(`devices/${deviceId}/secrets/spotify`)
    .set(
      {
        accessToken: json.access_token,
        expiresAt: Date.now() + json.expires_in * 1000,
        authMode: codeVerifier ? 'pkce' : 'confidential',
        ...(json.refresh_token ? { refreshToken: json.refresh_token } : {}),
        updatedAt: Date.now(),
      },
      { merge: true }
    );

  return { ok: true };
}

/**
 * Downloads & decodes a Spotify cover JPEG, resamples to 64x64 RGB565 little-endian (8,192 bytes),
 * and caches it by image URL so the standalone ESP32-S3 can render full-color album art with zero
 * on-device JPEG decoding overhead.
 */
export async function getSpotifyAlbumArtRgb565(
  deviceId: string
): Promise<Buffer | null> {
  const playback = await getSpotifyPlayback(deviceId);
  const url = playback?.albumArtUrl;
  if (!url) return null;

  if (artRgb565Cache.has(url)) {
    return artRgb565Cache.get(url) ?? null;
  }

  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const raw = new Uint8Array(await res.arrayBuffer());
    const decoded = jpeg.decode(raw, { useTArray: true });
    const { width, height, data } = decoded;
    if (!width || !height) return null;

    const out = Buffer.allocUnsafe(64 * 64 * 2);
    for (let y = 0; y < 64; y++) {
      const sy = Math.min(height - 1, Math.floor(((y + 0.5) * height) / 64));
      for (let x = 0; x < 64; x++) {
        const sx = Math.min(width - 1, Math.floor(((x + 0.5) * width) / 64));
        const idx = (sy * width + sx) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const rgb565 = ((r & 0xf8) << 8) | ((g & 0xfc) << 3) | (b >> 3);
        out.writeUInt16LE(rgb565, (y * 64 + x) * 2);
      }
    }

    if (artRgb565Cache.size >= 40) {
      const oldest = artRgb565Cache.keys().next().value;
      if (oldest) artRgb565Cache.delete(oldest);
    }
    artRgb565Cache.set(url, out);
    return out;
  } catch {
    return null;
  }
}

export async function getSpotifyPlayback(
  deviceId: string
): Promise<CompactSpotifyState | null> {
  const token = await getValidAccessToken(deviceId);
  if (!token) return null;

  const res = await fetch('https://api.spotify.com/v1/me/player', {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (res.status === 204 || !res.ok) {
    return {
      isPlaying: false,
      trackId: '',
      title: '',
      artist: '',
      album: '',
      deviceName: '',
    };
  }

  const data = (await res.json()) as {
    is_playing?: boolean;
    device?: { name?: string };
    item?: {
      id?: string;
      name?: string;
      artists?: { name: string }[];
      album?: { name?: string; images?: { url: string }[] };
    };
  };

  if (!data.item) return null;

  const images = data.item.album?.images ?? [];
  const albumArtUrl = images[images.length - 1]?.url || images[0]?.url;
  const palette = albumArtUrl
    ? await extractPaletteFromJpegUrl(albumArtUrl)
    : undefined;

  return {
    isPlaying: Boolean(data.is_playing),
    trackId: data.item.id ?? '',
    title: (data.item.name ?? '').slice(0, 48),
    artist: (data.item.artists ?? [])
      .map((a) => a.name)
      .join(', ')
      .slice(0, 48),
    album: (data.item.album?.name ?? '').slice(0, 48),
    deviceName: data.device?.name ?? 'Spotify',
    albumArtUrl,
    palette,
  };
}
