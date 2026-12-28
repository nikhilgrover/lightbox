import { WeatherConfig } from '../types/lightbox';

export interface OutdoorWeatherReading {
  tempF: number;
  label: string;
  condition: string;
}

export interface GeocodedCity {
  name: string;
  admin1?: string;
  country?: string;
  lat: number;
  lon: number;
  suggestedLabel: string;
}

export const WEATHER_PRESET_CITIES: WeatherConfig[] = [
  { label: 'BROOKLYN', cityName: 'Brooklyn, NY', lat: 40.6845, lon: -73.9779 },
  { label: 'NYC', cityName: 'New York, NY', lat: 40.7128, lon: -74.006 },
  { label: 'HOBOKEN', cityName: 'Hoboken, NJ', lat: 40.744, lon: -74.0324 },
  { label: 'QUEENS', cityName: 'Queens, NY', lat: 40.7282, lon: -73.7949 },
];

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

export async function fetchOutdoorWeather(
  weather: WeatherConfig
): Promise<OutdoorWeatherReading | null> {
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${weather.lat.toFixed(4)}` +
      `&longitude=${weather.lon.toFixed(4)}&current=temperature_2m,weather_code&temperature_unit=fahrenheit`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const json = (await res.json()) as {
      current?: { temperature_2m?: number; weather_code?: number };
    };
    const t = json.current?.temperature_2m;
    if (typeof t !== 'number' || !Number.isFinite(t)) return null;
    return {
      tempF: Math.round(t),
      label: (weather.label || 'NYC').trim().toUpperCase().slice(0, 10) || 'NYC',
      condition: weatherCodeToLabel(json.current?.weather_code ?? 0),
    };
  } catch {
    return null;
  }
}

export async function searchWeatherLocations(query: string): Promise<GeocodedCity[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=en&format=json`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const json = (await res.json()) as {
      results?: {
        name: string;
        admin1?: string;
        country?: string;
        latitude: number;
        longitude: number;
      }[];
    };
    return (json.results || []).map((r) => ({
      name: r.name,
      admin1: r.admin1,
      country: r.country,
      lat: r.latitude,
      lon: r.longitude,
      suggestedLabel: r.name.toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, 10).trim() || 'CITY',
    }));
  } catch {
    return [];
  }
}
