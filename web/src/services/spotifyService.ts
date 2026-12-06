import { SpotifyTrackState } from '../types/lightbox';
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

function getRedirectUri(): string {
  return import.meta.env.VITE_SPOTIFY_REDIRECT_URI || `${window.location.origin}/`;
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

/**
 * Start Spotify OAuth 2.0 PKCE flow (works directly from Firebase Hosting with no client secret).
 * Grants read access to active Echo Dot / Phone / Laptop playback state.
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
    scope: 'user-read-playback-state user-read-currently-playing',
  });

  window.location.href = `https://accounts.spotify.com/authorize?${params.toString()}`;
}

export async function handleSpotifyCallbackIfPresent(): Promise<boolean> {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  if (!code) return false;

  const clientId = getClientId();
  const verifier = localStorage.getItem(VERIFIER_STORAGE_KEY);
  if (!clientId || !verifier) return false;

  const redirectUri = getRedirectUri();
  const deviceId = import.meta.env.VITE_LIGHTBOX_DEVICE_ID || 'living-room-lightbox';

  // Prefer server-side exchange when deployed on Firebase Hosting so the refresh token
  // is stored securely in Firestore for standalone ESP32-S3 Echo Dot sync.
  const isProdHosting =
    window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1';

  if (isProdHosting) {
    try {
      const serverRes = await fetch('/api/spotify/exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId, code, redirectUri, codeVerifier: verifier }),
      });
      if (serverRes.ok) {
        localStorage.removeItem(VERIFIER_STORAGE_KEY);
        window.history.replaceState({}, document.title, window.location.pathname);
        return true;
      }
    } catch {
      // Fall back to direct browser PKCE exchange for local simulator testing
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
    // Clean ?code=... from URL
    window.history.replaceState({}, document.title, window.location.pathname);
    return true;
  }
  return false;
}

export async function fetchSpotifyCurrentlyPlaying(): Promise<{
  track: SpotifyTrackState | null;
  pixels64: Uint8ClampedArray | null;
} | null> {
  const token = getStoredSpotifyToken();
  if (!token) return null;

  const res = await fetch('https://api.spotify.com/v1/me/player', {
    headers: { Authorization: `Bearer ${token.accessToken}` },
  });

  if (res.status === 204) {
    return { track: null, pixels64: null };
  }
  if (!res.ok) {
    if (res.status === 401) clearSpotifyToken();
    return null;
  }

  const data = await res.json();
  const item = data.item;
  if (!item) return { track: null, pixels64: null };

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
    track: {
      isPlaying: Boolean(data.is_playing),
      trackId: item.id,
      title: item.name,
      artist: (item.artists || []).map((a: { name: string }) => a.name).join(', '),
      album: item.album?.name || '',
      deviceName: data.device?.name || 'Spotify Connect',
      albumArtUrl,
      extractedPalette,
      progressMs: data.progress_ms || 0,
      durationMs: item.duration_ms || 1,
      source: 'spotify_live',
    },
    pixels64,
  };
}
