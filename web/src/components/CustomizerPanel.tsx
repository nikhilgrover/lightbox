import React, { useState } from 'react';
import {
  ArtPattern,
  ClockStyle,
  DeviceTelemetry,
  DisplayMode,
  FirmwareManifest,
  LightboxConfig,
  MtaArrivalItem,
  OtaRequest,
} from '../types/lightbox';
import { CURATED_PALETTES, NYC_STATIONS } from '../data/presets';
import {
  GeocodedCity,
  OutdoorWeatherReading,
  searchWeatherLocations,
  WEATHER_PRESET_CITIES,
} from '../services/weatherService';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CloudSun,
  Compass,
  Cpu,
  DownloadCloud,
  Loader2,
  MapPin,
  Palette,
  RefreshCw,
  Search,
  Sliders,
  TrainFront,
  Wand2,
} from 'lucide-react';

interface CustomizerPanelProps {
  config: LightboxConfig;
  mtaArrivals: MtaArrivalItem[];
  mtaIsLive: boolean;
  outdoorWeather: OutdoorWeatherReading | null;
  deviceTelemetry: DeviceTelemetry | null;
  pendingOta: OtaRequest | null;
  latestManifest: FirmwareManifest | null;
  otaBusy: boolean;
  onUpdateConfig: (patch: Partial<LightboxConfig>) => void;
  onTriggerCloudOta: (manifest: FirmwareManifest) => void;
  onCancelCloudOta: () => void;
  onRefreshManifest: () => void;
}

const MODES: { id: DisplayMode; label: string }[] = [
  { id: 'smart_auto', label: 'Smart Auto' },
  { id: 'art', label: 'Ambient Art' },
  { id: 'music', label: 'Music Sync' },
  { id: 'text', label: 'Text Sign' },
  { id: 'clock', label: 'Clock' },
  { id: 'mta', label: 'NYC Subway' },
];

const ART_PATTERNS: { id: ArtPattern; label: string }[] = [
  { id: 'waves', label: 'Ocean Waves' },
  { id: 'aurora', label: 'Aurora' },
  { id: 'plasma', label: 'Plasma' },
  { id: 'lava', label: 'Lava Lamp' },
  { id: 'fireplace', label: 'Fireplace' },
  { id: 'rain', label: 'Pixel Rain' },
  { id: 'gradient', label: 'Breath Glow' },
  { id: 'mosaic', label: 'Stained Mosaic' },
];

const CLOCK_STYLES: { id: ClockStyle; label: string }[] = [
  { id: 'minimal_wave', label: 'Wave Backdrop' },
  { id: 'bold_center', label: 'Obsidian Bold' },
  { id: 'analog_glow', label: 'Analog Watch' },
  { id: 'ambient_split', label: 'Split Ambient' },
];

export const CustomizerPanel: React.FC<CustomizerPanelProps> = ({
  config,
  mtaArrivals,
  mtaIsLive,
  outdoorWeather,
  deviceTelemetry,
  pendingOta,
  latestManifest,
  otaBusy,
  onUpdateConfig,
  onTriggerCloudOta,
  onCancelCloudOta,
  onRefreshManifest,
}) => {
  const [cityQuery, setCityQuery] = useState('');
  const [cityResults, setCityResults] = useState<GeocodedCity[]>([]);
  const [searchingCity, setSearchingCity] = useState(false);

  const activeWeather = config.weather || WEATHER_PRESET_CITIES[0];

  const handleSearchCity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cityQuery.trim().length < 2) return;
    setSearchingCity(true);
    try {
      const results = await searchWeatherLocations(cityQuery);
      setCityResults(results);
    } finally {
      setSearchingCity(false);
    }
  };
  const updatePaletteStop = (idx: 0 | 1 | 2, color: string) => {
    const next: [string, string, string] = [...config.palette];
    next[idx] = color;
    onUpdateConfig({ palette: next, activePresetId: null });
  };

  return (
    <div className="space-y-5">
      {/* Display Mode Selector */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-white">
          <Wand2 className="w-3.5 h-3.5 text-amber-400" />
          <span>Display Mode</span>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
          {MODES.map((m) => (
            <button
              key={m.id}
              onClick={() => onUpdateConfig({ power: true, mode: m.id, activePresetId: null })}
              className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition-all ${
                config.mode === m.id
                  ? 'bg-amber-400 text-zinc-950 border-amber-400 shadow'
                  : 'bg-zinc-900/70 text-zinc-300 border-zinc-800 hover:border-zinc-700'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Art Pattern Picker */}
      {(config.mode === 'art' || config.mode === 'smart_auto') && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
            <Compass className="w-3.5 h-3.5 text-amber-400" />
            <span>Static &amp; Generative Art Pattern</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {ART_PATTERNS.map((pat) => (
              <button
                key={pat.id}
                onClick={() =>
                  onUpdateConfig({
                    power: true,
                    artPattern: pat.id,
                    mode: config.mode === 'smart_auto' ? 'smart_auto' : 'art',
                    activePresetId: null,
                  })
                }
                className={`py-2 px-2.5 rounded-xl text-xs font-semibold border transition-colors ${
                  config.artPattern === pat.id
                    ? 'bg-amber-400/15 border-amber-400/60 text-amber-300'
                    : 'bg-zinc-900/60 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                {pat.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Color Palette Customizer */}
      <div className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
            <Palette className="w-3.5 h-3.5 text-amber-400" />
            <span>Color Palette</span>
          </div>

          <div className="flex items-center gap-2">
            {([0, 1, 2] as const).map((idx) => (
              <label
                key={idx}
                className="flex items-center gap-1 cursor-pointer"
                title={`Color stop ${idx + 1}`}
              >
                <input
                  type="color"
                  value={config.palette[idx]}
                  onChange={(e) => updatePaletteStop(idx, e.target.value)}
                  className="w-7 h-7 rounded-lg bg-transparent border border-zinc-700 cursor-pointer"
                />
              </label>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
          {CURATED_PALETTES.map((pal) => (
            <button
              key={pal.id}
              onClick={() => onUpdateConfig({ palette: pal.colors, activePresetId: null })}
              className="p-1.5 rounded-xl bg-zinc-950 border border-zinc-800 hover:border-zinc-600 transition-colors text-left"
            >
              <div
                className="h-3 rounded-md mb-1"
                style={{
                  background: `linear-gradient(90deg, ${pal.colors[0]}, ${pal.colors[1]}, ${pal.colors[2]})`,
                }}
              />
              <span className="text-[10px] text-zinc-300 font-medium block truncate">
                {pal.name}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Motion & Optics Sliders */}
      <div className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-3.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-white">
          <Sliders className="w-3.5 h-3.5 text-amber-400" />
          <span>Fine-Tune Optics &amp; Motion</span>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <span className="text-zinc-300">Brightness</span>
            <span className="font-mono text-zinc-400">{config.brightness}%</span>
          </div>
          <input
            type="range"
            min={5}
            max={100}
            value={config.brightness}
            onChange={(e) => onUpdateConfig({ brightness: parseInt(e.target.value, 10) })}
            className="w-full lightbox-slider"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <span className="text-zinc-300">Animation Speed</span>
            <span className="font-mono text-zinc-400">{config.speed.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={0.15}
            max={2.6}
            step={0.05}
            value={config.speed}
            onChange={(e) => onUpdateConfig({ speed: parseFloat(e.target.value) })}
            className="w-full lightbox-slider"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-xs">
            <span className="text-zinc-300">Wave / Pattern Scale</span>
            <span className="font-mono text-zinc-400">{config.scale.toFixed(2)}×</span>
          </div>
          <input
            type="range"
            min={0.45}
            max={2.2}
            step={0.05}
            value={config.scale}
            onChange={(e) => onUpdateConfig({ scale: parseFloat(e.target.value) })}
            className="w-full lightbox-slider"
          />
        </div>
      </div>

      {/* Clock Options */}
      <div className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-3">
        <div className="flex items-center gap-1.5 text-xs font-bold text-white">
          <Clock className="w-3.5 h-3.5 text-amber-400" />
          <span>Clock Settings</span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {CLOCK_STYLES.map((cs) => (
            <button
              key={cs.id}
              onClick={() => onUpdateConfig({ clockStyle: cs.id, mode: 'clock', power: true })}
              className={`py-2 px-2.5 rounded-xl text-xs font-semibold border ${
                config.clockStyle === cs.id
                  ? 'bg-amber-400/15 border-amber-400/60 text-amber-300'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              {cs.label}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between text-xs pt-1">
          <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={config.clock24h}
              onChange={(e) => onUpdateConfig({ clock24h: e.target.checked })}
              className="accent-amber-400"
            />
            24-Hour Time
          </label>
          <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={config.showIndoorTemp}
              onChange={(e) => onUpdateConfig({ showIndoorTemp: e.target.checked })}
              className="accent-amber-400"
            />
            Show Outdoor Weather &amp; City
          </label>
        </div>

        {/* Outdoor Weather Location Picker (Open-Meteo Live) */}
        <div className="pt-2 border-t border-zinc-800/80 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="flex items-center gap-1.5 font-semibold text-zinc-300">
              <CloudSun className="w-3.5 h-3.5 text-amber-400" />
              <span>Outdoor Weather Location</span>
            </span>
            {outdoorWeather && (
              <span className="font-mono font-bold text-emerald-400">
                {outdoorWeather.tempF}°F {outdoorWeather.label}
              </span>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {WEATHER_PRESET_CITIES.map((city) => {
              const isSelected =
                Math.abs(activeWeather.lat - city.lat) < 0.02 &&
                Math.abs(activeWeather.lon - city.lon) < 0.02;
              return (
                <button
                  key={city.label}
                  type="button"
                  onClick={() => {
                    onUpdateConfig({ weather: city, showIndoorTemp: true });
                    setCityResults([]);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                    isSelected
                      ? 'bg-amber-400/20 border-amber-400/60 text-amber-300'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {city.cityName}
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSearchCity} className="flex gap-1.5">
            <input
              type="text"
              value={cityQuery}
              onChange={(e) => setCityQuery(e.target.value)}
              placeholder="Search any city (e.g. Chicago, Austin)..."
              className="flex-1 px-2.5 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder:text-zinc-500 focus:outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              disabled={searchingCity}
              className="px-2.5 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1"
            >
              {searchingCity ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Search className="w-3.5 h-3.5" />
              )}
              <span>Find</span>
            </button>
          </form>

          {cityResults.length > 0 && (
            <div className="space-y-1">
              {cityResults.map((r, idx) => (
                <button
                  key={`${r.lat}-${r.lon}-${idx}`}
                  type="button"
                  onClick={() => {
                    onUpdateConfig({
                      weather: {
                        label: r.suggestedLabel,
                        cityName: [r.name, r.admin1].filter(Boolean).join(', '),
                        lat: r.lat,
                        lon: r.lon,
                      },
                      showIndoorTemp: true,
                    });
                    setCityResults([]);
                    setCityQuery('');
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-left text-[11px] text-zinc-200"
                >
                  <span className="flex items-center gap-1.5 truncate">
                    <MapPin className="w-3 h-3 text-amber-400 shrink-0" />
                    <span className="truncate">
                      {r.name}
                      {r.admin1 ? `, ${r.admin1}` : ''}
                      {r.country ? ` (${r.country})` : ''}
                    </span>
                  </span>
                  <span className="font-mono text-[10px] text-amber-300 shrink-0 ml-2">
                    {r.suggestedLabel}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2 text-[11px]">
            <span className="text-zinc-400 shrink-0">Display Label:</span>
            <input
              type="text"
              maxLength={10}
              value={activeWeather.label}
              onChange={(e) =>
                onUpdateConfig({
                  weather: {
                    ...activeWeather,
                    label: e.target.value.toUpperCase().slice(0, 10),
                  },
                })
              }
              className="w-28 px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 font-mono text-xs text-white uppercase focus:outline-none focus:border-amber-400"
            />
            <span className="text-zinc-500 truncate">{activeWeather.cityName}</span>
          </div>
        </div>
      </div>

      {/* NYC MTA Subway Config */}
      <div className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
            <TrainFront className="w-3.5 h-3.5 text-amber-400" />
            <span>NYC MTA Subway Feed</span>
          </div>
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
              mtaIsLive
                ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                : 'bg-zinc-800 text-zinc-400'
            }`}
          >
            {mtaIsLive ? 'LIVE GTFS-RT' : 'SIMULATED'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <select
            value={config.mta.stationId}
            onChange={(e) => {
              const st = NYC_STATIONS.find((s) => s.stationId === e.target.value);
              if (st) {
                onUpdateConfig({
                  mta: { ...st, direction: config.mta.direction },
                  mode: 'mta',
                  power: true,
                });
              }
            }}
            className="px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:outline-none focus:border-amber-400"
          >
            {NYC_STATIONS.map((st) => (
              <option key={st.stationId} value={st.stationId}>
                {st.stationName} ({st.routes.join('/')})
              </option>
            ))}
          </select>

          <div className="grid grid-cols-3 gap-1">
            {(['N', 'S', 'BOTH'] as const).map((dir) => (
              <button
                key={dir}
                onClick={() =>
                  onUpdateConfig({
                    mta: { ...config.mta, direction: dir },
                  })
                }
                className={`py-2 rounded-xl text-[11px] font-bold border ${
                  config.mta.direction === dir
                    ? 'bg-amber-400 text-zinc-950 border-amber-400'
                    : 'bg-zinc-950 text-zinc-400 border-zinc-800'
                }`}
              >
                {dir === 'N' ? 'Manhattan' : dir === 'S' ? 'South' : 'Both'}
              </button>
            ))}
          </div>
        </div>

        {mtaArrivals.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {mtaArrivals.slice(0, 4).map((a, idx) => (
              <span
                key={`${a.routeId}-${idx}`}
                className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-[11px]"
              >
                <span
                  className="w-4 h-4 rounded-full flex items-center justify-center font-bold text-[10px]"
                  style={{ backgroundColor: a.color, color: a.textColor }}
                >
                  {a.routeId}
                </span>
                <span className="text-zinc-300">{a.destination}</span>
                <span className="font-mono font-bold text-amber-400">
                  {a.minutesAway <= 0 ? 'NOW' : `${a.minutesAway}m`}
                </span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Smart Automation Rules */}
      <div className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-2.5 text-xs">
        <p className="font-bold text-white">Smart Auto Rules</p>
        <label className="flex items-center justify-between text-zinc-300 cursor-pointer">
          <span>Auto-switch to Music when Spotify plays (any speaker)</span>
          <input
            type="checkbox"
            checked={config.schedule.autoMusicOnSpotify}
            onChange={(e) =>
              onUpdateConfig({
                schedule: { ...config.schedule, autoMusicOnSpotify: e.target.checked },
              })
            }
            className="accent-amber-400 w-4 h-4"
          />
        </label>
        <label className="flex items-center justify-between text-zinc-300 cursor-pointer">
          <span>Auto-dim at night (11 PM – 7 AM → {config.schedule.nightBrightness}%)</span>
          <input
            type="checkbox"
            checked={config.schedule.nightDimEnabled}
            onChange={(e) =>
              onUpdateConfig({
                schedule: { ...config.schedule, nightDimEnabled: e.target.checked },
              })
            }
            className="accent-amber-400 w-4 h-4"
          />
        </label>
        <label className="flex items-center justify-between text-zinc-300 cursor-pointer">
          <span>Show MTA departures on weekday mornings (8 – 9 AM)</span>
          <input
            type="checkbox"
            checked={config.schedule.commuteMtaEnabled}
            onChange={(e) =>
              onUpdateConfig({
                schedule: { ...config.schedule, commuteMtaEnabled: e.target.checked },
              })
            }
            className="accent-amber-400 w-4 h-4"
          />
        </label>
      </div>

      {/* Onboard Hardware Sensors (QMI8658 IMU & PCF85063 RTC) */}
      <div className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 font-bold text-white">
            <Compass className="w-3.5 h-3.5 text-amber-400" />
            <span>Hardware Sensors (IMU & RTC)</span>
          </div>
          {deviceTelemetry?.rtcSynced !== undefined && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              {deviceTelemetry.rtcSynced ? 'RTC SYNCED' : 'RTC READY'}
            </span>
          )}
        </div>

        <div className="space-y-1.5">
          <p className="text-[11px] text-zinc-400">Display Orientation (QMI8658 Accelerometer)</p>
          <div className="grid grid-cols-5 gap-1">
            {(['auto', '0', '90', '180', '270'] as const).map((rot) => {
              const active = (config.rotationMode || '0') === rot;
              return (
                <button
                  key={rot}
                  type="button"
                  onClick={() => onUpdateConfig({ rotationMode: rot })}
                  className={`py-1.5 rounded-xl text-[11px] font-bold border transition-all ${
                    active
                      ? 'bg-amber-400 text-zinc-950 border-amber-400'
                      : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  {rot === 'auto' ? 'Auto' : `${rot}°`}
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex items-center justify-between text-zinc-300 cursor-pointer pt-0.5">
          <span>Double-tap frame to cycle favorite modes</span>
          <input
            type="checkbox"
            checked={config.tapToCycle !== false}
            onChange={(e) => onUpdateConfig({ tapToCycle: e.target.checked })}
            className="accent-amber-400 w-4 h-4"
          />
        </label>

        {deviceTelemetry?.imuVector && (
          <p className="text-[10px] font-mono text-zinc-500">
            Live IMU: ({deviceTelemetry.imuVector}) • Active rotation: {deviceTelemetry.rotationDeg ?? 0}°
          </p>
        )}
      </div>

      {/* Device Status & Over-The-Air Firmware Update (Hybrid OTA) */}
      <div className="p-4 rounded-2xl bg-zinc-900/70 border border-zinc-800 space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-bold text-white">
            <Cpu className="w-3.5 h-3.5 text-emerald-400" />
            <span>Device &amp; Firmware (OTA)</span>
            {deviceTelemetry?.lastSeen && (
              <span
                className={`ml-1 px-1.5 py-0.5 rounded-full text-[9px] font-mono font-bold border ${
                  Date.now() - deviceTelemetry.lastSeen < 90_000
                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                    : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                }`}
              >
                {Date.now() - deviceTelemetry.lastSeen < 90_000
                  ? 'ONLINE'
                  : `SEEN ${Math.max(1, Math.round((Date.now() - deviceTelemetry.lastSeen) / 60_000))}M AGO`}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onRefreshManifest}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-[10px] font-semibold text-zinc-400 hover:text-zinc-200"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Check</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="p-2.5 rounded-xl bg-zinc-950/90 border border-zinc-800/80">
            <p className="text-zinc-500">Installed Firmware</p>
            <p className="font-mono font-bold text-white mt-0.5">
              {deviceTelemetry?.fwVersion ? `v${deviceTelemetry.fwVersion}` : 'Waiting for board...'}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-zinc-950/90 border border-zinc-800/80">
            <p className="text-zinc-500">Latest Published</p>
            <p className="font-mono font-bold text-emerald-400 mt-0.5">
              {latestManifest ? `v${latestManifest.version}` : 'None published'}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-zinc-950/90 border border-zinc-800/80">
            <p className="text-zinc-500">LAN OTA Address</p>
            <p className="font-mono text-zinc-300 mt-0.5 truncate">
              {deviceTelemetry?.localIp || 'lightbox.local'}
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-zinc-950/90 border border-zinc-800/80">
            <p className="text-zinc-500">Board Temp (PCB)</p>
            <p className="font-mono text-zinc-300 mt-0.5">
              {deviceTelemetry?.indoorTempF !== undefined
                ? `${Math.round(deviceTelemetry.indoorTempF)}°F${
                    deviceTelemetry.indoorHumidity !== undefined
                      ? ` • ${Math.round(deviceTelemetry.indoorHumidity)}% RH`
                      : ''
                  }`
                : '—'}
            </p>
          </div>
        </div>

        {deviceTelemetry?.otaError && (
          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/35 flex items-start gap-2 text-rose-200">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400 mt-0.5" />
            <div className="min-w-0 text-[11px]">
              <p className="font-bold text-rose-300">Last OTA Error Reported by Device</p>
              <p className="font-mono text-rose-200/90 break-all mt-0.5">
                {deviceTelemetry.otaError}
              </p>
            </div>
          </div>
        )}

        {!deviceTelemetry?.otaError &&
          !pendingOta &&
          latestManifest &&
          deviceTelemetry?.fwVersion === latestManifest.version && (
            <div className="px-2.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex items-center gap-2 text-[11px] text-emerald-300">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
              <span>Lightbox is up to date on v{deviceTelemetry.fwVersion}.</span>
            </div>
          )}

        {pendingOta ? (
          <div className="p-3 rounded-xl bg-amber-400/10 border border-amber-400/35 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-200">
              <Loader2 className="w-4 h-4 animate-spin shrink-0 text-amber-400" />
              <div>
                <p className="font-bold">Installing v{pendingOta.targetVersion} over Wi-Fi...</p>
                <p className="text-[11px] text-amber-300/80">
                  Lightbox will download, verify SHA-256, and reboot (~15s).
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onCancelCloudOta}
              className="px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-[11px] text-zinc-300 hover:text-white shrink-0"
            >
              Cancel
            </button>
          </div>
        ) : latestManifest ? (
          <div className="flex items-center justify-between gap-2 pt-0.5">
            <div className="min-w-0">
              <p className="text-[11px] text-zinc-300 truncate">
                {latestManifest.notes || `Firmware v${latestManifest.version}`}
              </p>
              <p className="text-[10px] font-mono text-zinc-500">
                {(latestManifest.size / 1024).toFixed(0)} KB • SHA-256 verified
              </p>
            </div>
            <button
              type="button"
              disabled={otaBusy}
              onClick={() => onTriggerCloudOta(latestManifest)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl font-bold text-xs shrink-0 transition-all ${
                deviceTelemetry?.fwVersion && deviceTelemetry.fwVersion !== latestManifest.version
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950'
                  : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700'
              }`}
            >
              {otaBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <DownloadCloud className="w-3.5 h-3.5" />
              )}
              <span>
                {deviceTelemetry?.fwVersion === latestManifest.version
                  ? 'Reinstall OTA'
                  : `Update to v${latestManifest.version}`}
              </span>
            </button>
          </div>
        ) : (
          <p className="text-[11px] text-zinc-500">
            LAN OTA (<span className="font-mono text-zinc-300">lightbox.local</span>) and Cloud Pull OTA are ready once firmware v1.1.0 is flashed.
          </p>
        )}
      </div>
    </div>
  );
};
