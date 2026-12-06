import * as admin from 'firebase-admin';

export interface CompactSpotifyState {
  isPlaying: boolean;
  trackId: string;
  title: string;
  artist: string;
  deviceName: string;
  albumArtUrl?: string;
}

interface SpotifySecretDoc {
  refreshToken: string;
  accessToken?: string;
  expiresAt?: number;
}

async function getValidAccessToken(deviceId: string): Promise<string | null> {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret) return null;

  const ref = admin.firestore().doc(`devices/${deviceId}/secrets/spotify`);
  const snap = await ref.get();
  if (!snap.exists) return null;

  const data = snap.data() as SpotifySecretDoc;
  if (data.accessToken && data.expiresAt && data.expiresAt > Date.now() + 60_000) {
    return data.accessToken;
  }

  if (!data.refreshToken) return null;

  const basic = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: data.refreshToken,
    }),
  });

  if (!res.ok) return null;
  const json = (await res.json()) as {
    access_token: string;
    expires_in: number;
    refresh_token?: string;
  };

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
    return { ok: false, error: `Spotify token exchange failed (HTTP ${res.status})` };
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
        ...(json.refresh_token ? { refreshToken: json.refresh_token } : {}),
        updatedAt: Date.now(),
      },
      { merge: true }
    );

  return { ok: true };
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
      album?: { images?: { url: string }[] };
    };
  };

  if (!data.item) return null;

  const images = data.item.album?.images ?? [];
  return {
    isPlaying: Boolean(data.is_playing),
    trackId: data.item.id ?? '',
    title: (data.item.name ?? '').slice(0, 48),
    artist: (data.item.artists ?? [])
      .map((a) => a.name)
      .join(', ')
      .slice(0, 48),
    deviceName: data.device?.name ?? 'Echo Dot',
    albumArtUrl: images[images.length - 1]?.url || images[0]?.url,
  };
}
