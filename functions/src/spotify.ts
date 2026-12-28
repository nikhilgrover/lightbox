import * as admin from 'firebase-admin';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const jpeg = require('jpeg-js') as {
  decode: (data: Uint8Array, opts?: { useTArray?: boolean }) => {
    width: number;
    height: number;
    data: Uint8Array;
  };
};

export interface SpotifyAccountSummary {
  id: string;
  displayName: string;
}

export interface CompactSpotifyState {
  isPlaying: boolean;
  trackId: string;
  title: string;
  artist: string;
  album: string;
  deviceName: string;
  accountId?: string;
  accountName?: string;
  albumArtUrl?: string;
  palette?: [string, string, string];
}

interface SpotifyAccountSecret {
  id: string;
  displayName: string;
  refreshToken: string;
  accessToken?: string;
  expiresAt?: number;
  authMode?: 'pkce' | 'confidential';
  updatedAt?: number;
}

interface SpotifySecretDoc {
  accounts?: Record<string, SpotifyAccountSecret>;
  // Legacy single-account fields (auto-migrated seamlessly into `accounts`)
  refreshToken?: string;
  accessToken?: string;
  expiresAt?: number;
  authMode?: 'pkce' | 'confidential';
  updatedAt?: number;
}

const paletteCache = new Map<string, [string, string, string]>();
const artRgb565Cache = new Map<string, Buffer>();

function sanitizeAccountKey(rawId: string): string {
  const cleaned = rawId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned || `acct_${Date.now()}`;
}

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
    const liftToMinPeak = (
      r: number,
      g: number,
      b: number,
      minPeak: number
    ): [number, number, number] => {
      const peak = Math.max(r, g, b);
      if (peak < 18) {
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

async function fetchSpotifyProfile(
  accessToken: string
): Promise<{ id: string; displayName: string } | null> {
  try {
    const res = await fetch('https://api.spotify.com/v1/me', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      id?: string;
      display_name?: string | null;
    };
    const rawId = data.id?.trim();
    if (!rawId) return null;
    const displayName = (data.display_name || rawId).trim().slice(0, 32);
    return { id: sanitizeAccountKey(rawId), displayName };
  } catch {
    return null;
  }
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

/**
 * Loads all linked household Spotify accounts for this Lightbox.
 * Seamlessly auto-migrates a legacy single-account secret doc into `accounts`
 * so existing links keep working with zero re-authentication.
 */
async function loadAndMigrateAccounts(
  deviceId: string
): Promise<Record<string, SpotifyAccountSecret>> {
  const ref = admin.firestore().doc(`devices/${deviceId}/secrets/spotify`);
  const snap = await ref.get();
  if (!snap.exists) return {};

  const data = snap.data() as SpotifySecretDoc | undefined;
  if (!data) return {};

  const accounts: Record<string, SpotifyAccountSecret> = { ...(data.accounts || {}) };

  // Migrate legacy top-level refreshToken/accessToken if present
  if (data.refreshToken || data.accessToken) {
    let token = data.accessToken;
    let expiresAt = data.expiresAt || 0;
    let refreshToken = data.refreshToken || '';

    const clientId = process.env.SPOTIFY_CLIENT_ID;
    const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
    if ((!token || expiresAt <= Date.now() + 60_000) && refreshToken && clientId) {
      const refreshed = await refreshAccessToken(
        clientId,
        clientSecret,
        refreshToken,
        data.authMode !== 'confidential'
      );
      if (refreshed) {
        token = refreshed.access_token;
        expiresAt = Date.now() + refreshed.expires_in * 1000;
        if (refreshed.refresh_token) refreshToken = refreshed.refresh_token;
      }
    }

    const profile = token ? await fetchSpotifyProfile(token) : null;
    const key = profile?.id || 'primary';
    const displayName = profile?.displayName || 'Spotify Account';

    if (!accounts[key]) {
      accounts[key] = {
        id: key,
        displayName,
        refreshToken,
        ...(token ? { accessToken: token } : {}),
        ...(expiresAt ? { expiresAt } : {}),
        authMode: data.authMode || 'pkce',
        updatedAt: data.updatedAt || Date.now(),
      };
    }

    await ref.set(
      {
        accounts,
        refreshToken: admin.firestore.FieldValue.delete(),
        accessToken: admin.firestore.FieldValue.delete(),
        expiresAt: admin.firestore.FieldValue.delete(),
        authMode: admin.firestore.FieldValue.delete(),
      },
      { merge: true }
    );
  }

  return accounts;
}

export async function getLinkedSpotifyAccounts(
  deviceId: string
): Promise<SpotifyAccountSummary[]> {
  const accounts = await loadAndMigrateAccounts(deviceId);
  return Object.values(accounts)
    .filter((a) => Boolean(a.refreshToken || a.accessToken))
    .sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0))
    .map((a) => ({
      id: a.id,
      displayName: a.displayName || a.id,
    }));
}

export async function isSpotifyLinked(deviceId: string): Promise<boolean> {
  const list = await getLinkedSpotifyAccounts(deviceId);
  return list.length > 0;
}

export async function disconnectSpotify(
  deviceId: string,
  accountId?: string
): Promise<SpotifyAccountSummary[]> {
  const ref = admin.firestore().doc(`devices/${deviceId}/secrets/spotify`);

  if (!accountId) {
    await ref.delete();
    return [];
  }

  const accounts = await loadAndMigrateAccounts(deviceId);
  const key = sanitizeAccountKey(accountId);
  if (!accounts[key]) {
    return Object.values(accounts).map((a) => ({ id: a.id, displayName: a.displayName }));
  }

  delete accounts[key];
  const remaining = Object.values(accounts);
  if (remaining.length === 0) {
    await ref.delete();
    return [];
  }

  await ref.update(
    new admin.firestore.FieldPath('accounts', key),
    admin.firestore.FieldValue.delete()
  );
  return remaining
    .sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0))
    .map((a) => ({ id: a.id, displayName: a.displayName || a.id }));
}

async function getValidAccountAccessToken(
  deviceId: string,
  account: SpotifyAccountSecret
): Promise<string | null> {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId) return null;

  if (account.accessToken && account.expiresAt && account.expiresAt > Date.now() + 60_000) {
    return account.accessToken;
  }

  if (!account.refreshToken) return null;

  const json = await refreshAccessToken(
    clientId,
    clientSecret,
    account.refreshToken,
    account.authMode !== 'confidential'
  );
  if (!json) return null;

  const updated: SpotifyAccountSecret = {
    ...account,
    accessToken: json.access_token,
    expiresAt: Date.now() + json.expires_in * 1000,
    ...(json.refresh_token ? { refreshToken: json.refresh_token } : {}),
  };

  await admin
    .firestore()
    .doc(`devices/${deviceId}/secrets/spotify`)
    .set({ accounts: { [account.id]: updated } }, { merge: true });

  return json.access_token;
}

export async function exchangeSpotifyCode(
  deviceId: string,
  code: string,
  redirectUri: string,
  codeVerifier?: string
): Promise<{
  ok: boolean;
  error?: string;
  account?: SpotifyAccountSummary;
  accounts?: SpotifyAccountSummary[];
}> {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId) {
    return { ok: false, error: 'SPOTIFY_CLIENT_ID is not configured on Functions.' };
  }

  // Ensure any legacy single-account link is preserved before adding another account
  const existing = await loadAndMigrateAccounts(deviceId);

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

  const profile = await fetchSpotifyProfile(json.access_token);
  const existingCount = Object.keys(existing).length;
  const key = profile?.id || sanitizeAccountKey(`acct_${Date.now()}`);
  const displayName = profile?.displayName || `Spotify Account ${existingCount + 1}`;
  const prev = existing[key];

  const savedAccount: SpotifyAccountSecret = {
    id: key,
    displayName,
    accessToken: json.access_token,
    refreshToken: json.refresh_token || prev?.refreshToken || '',
    expiresAt: Date.now() + json.expires_in * 1000,
    authMode: codeVerifier ? 'pkce' : 'confidential',
    updatedAt: Date.now(),
  };

  await admin
    .firestore()
    .doc(`devices/${deviceId}/secrets/spotify`)
    .set(
      {
        accounts: {
          [key]: savedAccount,
        },
      },
      { merge: true }
    );

  const mergedAccounts = { ...existing, [key]: savedAccount };
  const summaries = Object.values(mergedAccounts)
    .sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0))
    .map((a) => ({ id: a.id, displayName: a.displayName || a.id }));

  return {
    ok: true,
    account: { id: key, displayName },
    accounts: summaries,
  };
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

async function fetchAccountPlayback(
  deviceId: string,
  account: SpotifyAccountSecret
): Promise<CompactSpotifyState | null> {
  const token = await getValidAccountAccessToken(deviceId, account);
  if (!token) return null;

  const res = await fetch('https://api.spotify.com/v1/me/player', {
    headers: { Authorization: `Bearer ${token}` },
  });

  if (res.status === 204 || !res.ok) {
    return null;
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
    accountId: account.id,
    accountName: account.displayName || account.id,
    albumArtUrl,
    palette,
  };
}

/**
 * Polls all linked household Spotify accounts in parallel and returns:
 * 1. Whichever account is actively playing right now, OR
 * 2. A paused track if one is cued up, OR
 * 3. An empty idle state if accounts are linked but nothing is playing.
 */
export async function getSpotifyPlayback(
  deviceId: string
): Promise<CompactSpotifyState | null> {
  const accountsMap = await loadAndMigrateAccounts(deviceId);
  const accounts = Object.values(accountsMap).filter((a) =>
    Boolean(a.refreshToken || a.accessToken)
  );
  if (accounts.length === 0) return null;

  const results = await Promise.all(
    accounts.map((acct) => fetchAccountPlayback(deviceId, acct).catch(() => null))
  );

  const active = results.find((r) => r && r.isPlaying && r.title);
  if (active) return active;

  const paused = results.find((r) => r && r.title);
  if (paused) return paused;

  return {
    isPlaying: false,
    trackId: '',
    title: '',
    artist: '',
    album: '',
    deviceName: '',
  };
}
