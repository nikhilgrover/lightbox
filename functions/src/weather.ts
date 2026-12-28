export interface CompactWeather {
  tempF: number;
  label: string;
  condition: string;
}

const weatherCache = new Map<string, { ts: number; data: CompactWeather }>();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

function weatherCodeToLabel(code: number): string {
  if (code === 0) return 'CLEAR';
  if (code <= 3) return 'CLOUDY';
  if (code <= 48) return 'FOG';
  if (code <= 67) return 'RAIN';
  if (code <= 77) return 'SNOW';
  if (code <= 82) return 'SHOWERS';
  if (code <= 86) return 'SNOW';
  return 'STORM';
}

/**
 * Fetches live outdoor temperature (Fahrenheit) from Open-Meteo (free, no API key)
 * and caches by rounded lat/lon for 10 minutes so /api/deviceSync stays blazing fast.
 */
export async function getCompactWeather(
  lat = 40.6845,
  lon = -73.9779,
  label = 'BROOKLYN'
): Promise<CompactWeather | null> {
  const safeLat = Number.isFinite(lat) ? lat : 40.6845;
  const safeLon = Number.isFinite(lon) ? lon : -73.9779;
  const cleanLabel = (label || 'NYC').trim().toUpperCase().slice(0, 10) || 'NYC';
  const cacheKey = `${safeLat.toFixed(3)},${safeLon.toFixed(3)}`;

  const hit = weatherCache.get(cacheKey);
  if (hit && Date.now() - hit.ts < CACHE_TTL_MS) {
    return { ...hit.data, label: cleanLabel };
  }

  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${safeLat.toFixed(4)}` +
      `&longitude=${safeLon.toFixed(4)}&current=temperature_2m,weather_code&temperature_unit=fahrenheit`;
    const res = await fetch(url);
    if (!res.ok) return hit ? { ...hit.data, label: cleanLabel } : null;

    const json = (await res.json()) as {
      current?: { temperature_2m?: number; weather_code?: number };
    };
    const temp = json.current?.temperature_2m;
    if (typeof temp !== 'number' || !Number.isFinite(temp)) {
      return hit ? { ...hit.data, label: cleanLabel } : null;
    }

    const data: CompactWeather = {
      tempF: Math.round(temp),
      label: cleanLabel,
      condition: weatherCodeToLabel(json.current?.weather_code ?? 0),
    };
    weatherCache.set(cacheKey, { ts: Date.now(), data });
    return data;
  } catch {
    return hit ? { ...hit.data, label: cleanLabel } : null;
  }
}
