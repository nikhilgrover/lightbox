import { SpotifyLinkedAccount, SpotifyTrackState } from '../types/lightbox';
import { extractPaletteFromImage } from '../engine/colorUtils';

const TOKEN_STORAGE_KEY = 'lightbox_spotify_token';
const VERIFIER_STORAGE_KEY = 'lightbox_spotify_pkce_verifier';

interface StoredToken {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
}

function getClientId(): string {
  return import.meta.env.VITE_SPOTIFY_CLIENT_ID || '';
}

function getDeviceId(): string {
  return import.meta.env.VITE_LIGHTBOX_DEVICE_ID || 'living-room-lightbox';
}

function getRedirectUri(): string {
  if (isProdHosting()) {
    return `${window.location.origin}/`;
  }
  return import.meta.env.VITE_SPOTIFY_REDIRECT_URI || `${window.location.origin}/`;
}

function isProdHosting(): boolean {
  return (
    window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1'
  );
}

function base64UrlEncode(buffer: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(buffer)))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

export function isSpotifyConfigured(): boolean {
  return Boolean(getClientId());
}

export function getStoredSpotifyToken(): StoredToken | null {
  try {
    const raw = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredToken;
    if (parsed.expiresAt > Date.now() + 30_000) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function clearSpotifyToken(): void {
  localStorage.removeItem(TOKEN_STORAGE_KEY);
}

export async function disconnectSpotifyAccount(
  accountId?: string
): Promise<SpotifyLinkedAccount[]> {
  if (!accountId) clearSpotifyToken();
  if (isProdHosting()) {
    try {
      const qs = new URLSearchParams({ deviceId: getDeviceId() });
      if (accountId) qs.set('accountId', accountId);
      const res = await fetch(`/api/spotify/exchange?${qs.toString()}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        const data = (await res.json()) as { accounts?: SpotifyLinkedAccount[] };
        return data.accounts ?? [];
      }
    } catch {
      // Ignore network error during disconnect
    }
  }
  return [];
}

/**
 * Start Spotify OAuth 2.0 PKCE flow (speaker-agnostic + multi-account household support).
 * Uses show_dialog=true so additional household members can easily choose "Not you?"
 * to link their own Spotify account even on a shared browser.
 */
export async function startSpotifyLogin(): Promise<void> {
  const clientId = getClientId();
  if (!clientId) {
    throw new Error('Set VITE_SPOTIFY_CLIENT_ID in web/.env to link your Spotify account.');
  }

  const randomBytes = new Uint8Array(64);
  crypto.getRandomValues(randomBytes);
  const verifier = base64UrlEncode(randomBytes.buffer);
  localStorage.setItem(VERIFIER_STORAGE_KEY, verifier);

  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = base64UrlEncode(digest);

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: getRedirectUri(),
    code_challenge_method: 'S256',
    code_challenge: challenge,
    scope: 'user-read-playback-state user-read-currently-playing user-read-private',
    show_dialog: 'true',
  });

  window.location.href = `https://accounts.spotify.com/authorize?${params.toString()}`;
}

export interface SpotifyCallbackResult {
  handled: boolean;
  error?: string;
  accounts?: SpotifyLinkedAccount[];
}

export async function handleSpotifyCallbackIfPresent(): Promise<SpotifyCallbackResult> {
  const params = new URLSearchParams(window.location.search);
  const oauthError = params.get('error');
  if (oauthError) {
    localStorage.removeItem(VERIFIER_STORAGE_KEY);
    window.history.replaceState({}, document.title, window.location.pathname);
    return {
      handled: true,
      error:
        oauthError === 'access_denied'
          ? 'Spotify login was cancelled.'
          : `Spotify authorization failed: ${oauthError}`,
    };
  }

  const code = params.get('code');
  if (!code) return { handled: false };

  const clientId = getClientId();
  const verifier = localStorage.getItem(VERIFIER_STORAGE_KEY);
  if (!clientId || !verifier) return { handled: false };

  const redirectUri = getRedirectUri();
  const deviceId = getDeviceId();

  // Prefer server-side exchange on Firebase Hosting so refresh tokens for all household
  // accounts are stored securely in Firestore for standalone ESP32-S3 sync.
  if (isProdHosting()) {
    try {
      const serverRes = await fetch('/api/spotify/exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId, code, redirectUri, codeVerifier: verifier }),
      });
      const payload = (await serverRes.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        accounts?: SpotifyLinkedAccount[];
      };
      localStorage.removeItem(VERIFIER_STORAGE_KEY);
      window.history.replaceState({}, document.title, window.location.pathname);
      if (serverRes.ok && payload.ok) {
        return { handled: true, accounts: payload.accounts };
      }
      return {
        handled: true,
        error: payload.error || 'Could not link Spotify account. Ensure this email is allowlisted in Spotify Developer Dashboard.',
      };
    } catch {
      // Fall back to direct browser PKCE exchange for local testing
    }
  }

  const body = new URLSearchParams({
    client_id: clientId,
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    code_verifier: verifier,
  });

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });

  if (res.ok) {
    const data = await res.json();
    const token: StoredToken = {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
    };
    localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(token));
    localStorage.removeItem(VERIFIER_STORAGE_KEY);
    window.history.replaceState({}, document.title, window.location.pathname);
    return { handled: true };
  }
  return { handled: true, error: 'Spotify token exchange failed.' };
}

export interface SpotifyPollResult {
  connected: boolean;
  accounts: SpotifyLinkedAccount[];
  track: SpotifyTrackState | null;
  pixels64: Uint8ClampedArray | null;
}

export async function fetchSpotifyCurrentlyPlaying(): Promise<SpotifyPollResult | null> {
  // 1. On Firebase Hosting, poll server-side status across all linked household accounts
  if (isProdHosting()) {
    try {
      const res = await fetch(
        `/api/spotify/exchange?deviceId=${encodeURIComponent(getDeviceId())}`
      );
      if (res.ok) {
        const json = (await res.json()) as {
          configured?: boolean;
          connected?: boolean;
          accounts?: SpotifyLinkedAccount[];
          track?: {
            isPlaying: boolean;
            trackId: string;
            title: string;
            artist: string;
            album?: string;
            deviceName?: string;
            accountId?: string;
            accountName?: string;
            albumArtUrl?: string;
            palette?: [string, string, string];
          } | null;
        };
        const accounts = json.accounts ?? [];
        if (!json.connected) {
          return { connected: false, accounts: [], track: null, pixels64: null };
        }
        const t = json.track;
        if (!t || !t.title) {
          return { connected: true, accounts, track: null, pixels64: null };
        }
        let pixels64: Uint8ClampedArray | null = null;
        let extractedPalette = t.palette;
        if (t.albumArtUrl) {
          const extracted = await extractPaletteFromImage(t.albumArtUrl).catch(() => null);
          if (extracted) {
            pixels64 = extracted.pixels64;
            if (!extractedPalette) extractedPalette = extracted.palette;
          }
        }
        return {
          connected: true,
          accounts,
          track: {
            isPlaying: Boolean(t.isPlaying),
            trackId: t.trackId,
            title: t.title,
            artist: t.artist,
            album: t.album || '',
            deviceName: t.deviceName || 'Spotify',
            accountId: t.accountId,
            accountName: t.accountName,
            albumArtUrl: t.albumArtUrl,
            extractedPalette,
            progressMs: 0,
            durationMs: 1,
            source: 'spotify_live',
          },
          pixels64,
        };
      }
    } catch {
      // Fall through to local token check
    }
  }

  // 2. Local dev fallback using browser PKCE token
  const token = getStoredSpotifyToken();
  if (!token) return { connected: false, accounts: [], track: null, pixels64: null };

  const localAccount: SpotifyLinkedAccount = { id: 'local', displayName: 'Local Browser' };

  const res = await fetch('https://api.spotify.com/v1/me/player', {
    headers: { Authorization: `Bearer ${token.accessToken}` },
  });

  if (res.status === 204) {
    return { connected: true, accounts: [localAccount], track: null, pixels64: null };
  }
  if (!res.ok) {
    if (res.status === 401) clearSpotifyToken();
    return { connected: false, accounts: [], track: null, pixels64: null };
  }

  const data = await res.json();
  const item = data.item;
  if (!item) return { connected: true, accounts: [localAccount], track: null, pixels64: null };

  const albumArtUrl: string | undefined =
    item.album?.images?.[item.album.images.length - 1]?.url || item.album?.images?.[0]?.url;

  let extractedPalette: [string, string, string] | undefined;
  let pixels64: Uint8ClampedArray | null = null;
  if (albumArtUrl) {
    const extracted = await extractPaletteFromImage(albumArtUrl);
    if (extracted) {
      extractedPalette = extracted.palette;
      pixels64 = extracted.pixels64;
    }
  }

  return {
    connected: true,
    accounts: [localAccount],
    track: {
      isPlaying: Boolean(data.is_playing),
      trackId: item.id,
      title: item.name,
      artist: (item.artists || []).map((a: { name: string }) => a.name).join(', '),
      album: item.album?.name || '',
      deviceName: data.device?.name || 'Spotify',
      accountId: localAccount.id,
      accountName: localAccount.displayName,
      albumArtUrl,
      extractedPalette,
      progressMs: data.progress_ms || 0,
      durationMs: item.duration_ms || 1,
      source: 'spotify_live',
    },
    pixels64,
  };
}
