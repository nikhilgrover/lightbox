import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Cloud,
  CloudOff,
  Loader2,
  Music2,
  Power,
  RotateCcw,
  Send,
  Sliders,
  Sparkles,
  Sun,
  Type,
} from 'lucide-react';
import {
  AudioFrame,
  DeviceTelemetry,
  DisplayMode,
  FirmwareManifest,
  LightboxConfig,
  LightboxPreset,
  MtaArrivalItem,
  OtaRequest,
  SpotifyLinkedAccount,
  SpotifyTrackState,
} from './types/lightbox';
import {
  BUILT_IN_PRESETS,
  DEFAULT_CONFIG,
  DEMO_SPOTIFY_TRACKS,
} from './data/presets';
import { LightboxAudioAnalyzer } from './engine/audioAnalyzer';
import {
  cancelCloudOtaUpdate,
  deleteCloudPreset,
  isFirebaseConfigured,
  loadLocalConfig,
  loadLocalCustomPresets,
  pushDeviceConfig,
  requestCloudOtaUpdate,
  saveCloudPreset,
  saveLocalCustomPresets,
  subscribeToDeviceConfig,
} from './services/firebase';
import { fetchLiveMtaArrivals, getFallbackMtaArrivals } from './services/mtaService';
import {
  fetchOutdoorWeather,
  OutdoorWeatherReading,
  WEATHER_PRESET_CITIES,
} from './services/weatherService';
import {
  fetchSpotifyCurrentlyPlaying,
  handleSpotifyCallbackIfPresent,
} from './services/spotifyService';
import { MatrixSimulator } from './components/MatrixSimulator';
import { PresetGrid } from './components/PresetGrid';
import { MusicPanel } from './components/MusicPanel';
import { CustomizerPanel } from './components/CustomizerPanel';
import { TextPanel } from './components/TextPanel';
import { VoiceBar } from './components/VoiceBar';
import { HomePage } from './components/HomePage';

type ViewKey = 'home' | 'controls';
type TabKey = 'presets' | 'music' | 'text' | 'customize';

const EMPTY_AUDIO: AudioFrame = {
  bands: Array(16).fill(0),
  bass: 0,
  mid: 0,
  treble: 0,
  energy: 0,
  beat: false,
  beatDecay: 0,
};

export const App: React.FC = () => {
  const [config, setConfig] = useState<LightboxConfig>(() =>
    loadLocalConfig(DEFAULT_CONFIG)
  );
  const [appliedConfig, setAppliedConfig] = useState<LightboxConfig>(() =>
    loadLocalConfig(DEFAULT_CONFIG)
  );
  const [hasPendingChanges, setHasPendingChanges] = useState(false);
  const [applyStatus, setApplyStatus] = useState<'idle' | 'applying' | 'applied' | 'error'>('idle');
  const [applyError, setApplyError] = useState<string | null>(null);
  const [customPresets, setCustomPresets] = useState<LightboxPreset[]>(() =>
    loadLocalCustomPresets()
  );
  const [activeView, setActiveView] = useState<ViewKey>('home');
  const [activeTab, setActiveTab] = useState<TabKey>('presets');
  const [resolvedMode, setResolvedMode] =
    useState<Exclude<DisplayMode, 'smart_auto'>>('art');

  // Audio state
  const analyzerRef = useRef<LightboxAudioAnalyzer>(new LightboxAudioAnalyzer());
  const [audioMode, setAudioMode] = useState<'off' | 'mic' | 'demo_beat'>('demo_beat');
  const [audioFrame, setAudioFrame] = useState<AudioFrame>(EMPTY_AUDIO);
  const [micError, setMicError] = useState<string | null>(null);

  // Spotify state (multi-account live API if linked on Lightbox, otherwise demo tracks for simulator)
  const [demoTrackIdx, setDemoTrackIdx] = useState(0);
  const [demoPlaying, setDemoPlaying] = useState(true);
  const [spotifyConnected, setSpotifyConnected] = useState(false);
  const [spotifyAccounts, setSpotifyAccounts] = useState<SpotifyLinkedAccount[]>([]);
  const [spotifyError, setSpotifyError] = useState<string | null>(null);
  const [liveSpotify, setLiveSpotify] = useState<SpotifyTrackState | null>(null);
  const [albumPixels64, setAlbumPixels64] = useState<Uint8ClampedArray | null>(null);

  // MTA Subway state
  const [mtaArrivals, setMtaArrivals] = useState<MtaArrivalItem[]>(() =>
    getFallbackMtaArrivals(DEFAULT_CONFIG.mta)
  );
  const [mtaIsLive, setMtaIsLive] = useState(false);

  // Live outdoor weather state (Open-Meteo)
  const [outdoorWeather, setOutdoorWeather] = useState<OutdoorWeatherReading | null>(null);

  // Device telemetry & Cloud OTA state
  const [deviceTelemetry, setDeviceTelemetry] = useState<DeviceTelemetry | null>(null);
  const [pendingOta, setPendingOta] = useState<OtaRequest | null>(null);
  const [latestManifest, setLatestManifest] = useState<FirmwareManifest | null>(null);
  const [otaBusy, setOtaBusy] = useState(false);

  const firebaseLive = isFirebaseConfigured();

  const effectiveSpotify: SpotifyTrackState | null = useMemo(() => {
    if (spotifyConnected) return liveSpotify;
    const demo = DEMO_SPOTIFY_TRACKS[demoTrackIdx % DEMO_SPOTIFY_TRACKS.length];
    return { ...demo, isPlaying: demoPlaying };
  }, [spotifyConnected, liveSpotify, demoTrackIdx, demoPlaying]);

  const allPresets = useMemo(
    () => [...BUILT_IN_PRESETS, ...customPresets],
    [customPresets]
  );

  // Update local preview state immediately; user clicks "Apply to Lightbox" to push live
  const updateConfig = useCallback((patch: Partial<LightboxConfig>) => {
    setConfig((prev) => ({
      ...prev,
      ...patch,
    }));
    setHasPendingChanges(true);
    setApplyStatus('idle');
    setApplyError(null);
  }, []);

  // Explicitly push current preview config to Firestore / Lightbox with clear feedback
  const handleApplyToDevice = useCallback(async (overrideConfig?: LightboxConfig) => {
    const toPush: LightboxConfig = {
      ...(overrideConfig ?? config),
      updatedAt: Date.now(),
    };
    setApplyStatus('applying');
    setApplyError(null);
    try {
      await pushDeviceConfig(toPush);
      setConfig(toPush);
      setAppliedConfig(toPush);
      setHasPendingChanges(false);
      setApplyStatus('applied');
      setTimeout(() => {
        setApplyStatus((cur) => (cur === 'applied' ? 'idle' : cur));
      }, 2800);
    } catch (err) {
      setApplyStatus('error');
      setApplyError(err instanceof Error ? err.message : 'Failed to sync to Lightbox');
    }
  }, [config]);

  const handleRevertChanges = useCallback(() => {
    setConfig(appliedConfig);
    setHasPendingChanges(false);
    setApplyStatus('idle');
    setApplyError(null);
  }, [appliedConfig]);

  // Real-time Firestore listener when Firebase is configured
  useEffect(() => {
    return subscribeToDeviceConfig((remotePatch, meta) => {
      if (meta?.deviceStatus) setDeviceTelemetry(meta.deviceStatus);
      if (meta && 'otaRequest' in meta) setPendingOta(meta.otaRequest ?? null);
      setAppliedConfig((prev) => {
        if ((remotePatch.updatedAt || 0) <= prev.updatedAt) return prev;
        const merged = { ...prev, ...remotePatch };
        setConfig((cur) => (hasPendingChanges ? cur : merged));
        return merged;
      });
    });
  }, [hasPendingChanges]);

  const fetchFirmwareManifest = useCallback(async () => {
    try {
      const res = await fetch('/firmware/manifest.json', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as FirmwareManifest;
      if (data?.version && data?.url) {
        setLatestManifest(data);
      }
    } catch {
      // Manifest not yet published locally
    }
  }, []);

  useEffect(() => {
    fetchFirmwareManifest();
  }, [fetchFirmwareManifest]);

  const handleTriggerCloudOta = useCallback(async (manifest: FirmwareManifest) => {
    setOtaBusy(true);
    try {
      await requestCloudOtaUpdate(manifest);
    } finally {
      setOtaBusy(false);
    }
  }, []);

  const handleCancelCloudOta = useCallback(async () => {
    await cancelCloudOtaUpdate();
  }, []);

  // Handle Spotify PKCE OAuth redirect & poll active playback across all household accounts
  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      const result = await fetchSpotifyCurrentlyPlaying();
      if (!cancelled && result) {
        setSpotifyConnected(result.connected);
        setSpotifyAccounts(result.accounts);
        setLiveSpotify(result.track);
        setAlbumPixels64(result.pixels64);
      }
    };

    handleSpotifyCallbackIfPresent()
      .then((cb) => {
        if (cancelled) return;
        if (cb.handled) {
          setActiveView('controls');
          setActiveTab('music');
          if (cb.error) {
            setSpotifyError(cb.error);
          } else {
            setSpotifyError(null);
            if (cb.accounts) {
              setSpotifyAccounts(cb.accounts);
              setSpotifyConnected(cb.accounts.length > 0);
            }
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) poll();
      });

    const id = setInterval(poll, 3500);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  // Poll live NYC MTA GTFS-Realtime Protobuf feeds every 20s
  useEffect(() => {
    let cancelled = false;
    const refreshMta = async () => {
      const res = await fetchLiveMtaArrivals(config.mta);
      if (!cancelled) {
        setMtaArrivals(res.arrivals);
        setMtaIsLive(res.isLive);
      }
    };
    refreshMta();
    const id = setInterval(refreshMta, 20_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [config.mta]);

  // Poll live outdoor weather from Open-Meteo every 10 minutes (and on city change)
  const weatherLat = config.weather?.lat ?? WEATHER_PRESET_CITIES[0].lat;
  const weatherLon = config.weather?.lon ?? WEATHER_PRESET_CITIES[0].lon;
  const weatherLabel = config.weather?.label ?? WEATHER_PRESET_CITIES[0].label;
  const weatherCityName = config.weather?.cityName ?? WEATHER_PRESET_CITIES[0].cityName;

  useEffect(() => {
    let cancelled = false;
    const refreshWeather = async () => {
      const res = await fetchOutdoorWeather({
        lat: weatherLat,
        lon: weatherLon,
        label: weatherLabel,
        cityName: weatherCityName,
      });
      if (!cancelled && res) setOutdoorWeather(res);
    };
    refreshWeather();
    const id = setInterval(refreshWeather, 10 * 60_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [weatherLat, weatherLon, weatherLabel, weatherCityName]);

  // Cleanup mic on unmount
  useEffect(() => {
    const analyzer = analyzerRef.current;
    return () => analyzer.stopMic();
  }, []);

  const handleStartMic = async () => {
    try {
      setMicError(null);
      await analyzerRef.current.startMic();
      setAudioMode('mic');
    } catch {
      setMicError(
        'Microphone permission denied or unavailable. You can still use Demo Beat mode.'
      );
    }
  };

  const handleSetAudioMode = (mode: 'off' | 'demo_beat') => {
    setMicError(null);
    analyzerRef.current.setMode(mode);
    setAudioMode(mode);
  };

  const handleSelectPreset = (preset: LightboxPreset) => {
    updateConfig({
      ...preset.patch,
      activePresetId: preset.id,
    });
  };

  const handleSaveCustomPreset = (name: string, emoji: string) => {
    const id = `custom-${Date.now()}`;
    const newPreset: LightboxPreset = {
      id,
      name,
      emoji,
      subtitle: `${config.mode.toUpperCase()} • ${config.brightness}%`,
      builtIn: false,
      patch: {
        power: true,
        mode: config.mode,
        artPattern: config.artPattern,
        musicStyle: config.musicStyle,
        clockStyle: config.clockStyle,
        text: { ...config.text },
        palette: [...config.palette] as [string, string, string],
        brightness: config.brightness,
        speed: config.speed,
        scale: config.scale,
        audioSensitivity: config.audioSensitivity,
        useAlbumPalette: config.useAlbumPalette,
      },
    };
    const next = [...customPresets, newPreset];
    setCustomPresets(next);
    saveLocalCustomPresets(next);
    saveCloudPreset(newPreset).catch(() => {});
    updateConfig({ activePresetId: id });
  };

  const handleDeleteCustomPreset = (id: string) => {
    const next = customPresets.filter((p) => p.id !== id);
    setCustomPresets(next);
    saveLocalCustomPresets(next);
    deleteCloudPreset(id).catch(() => {});
  };

  const handleOpenControls = useCallback((tab?: TabKey) => {
    if (tab) setActiveTab(tab);
    setActiveView('controls');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <div className="min-h-screen bg-[#090b10] text-zinc-100 pb-14">
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 backdrop-blur-xl bg-[#090b10]/85 border-b border-zinc-900">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-2 sm:gap-3">
          <button
            type="button"
            onClick={() => {
              setActiveView('home');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="flex items-center gap-2.5 text-left group"
            title="Home & User Guide"
          >
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-400 via-purple-500 to-amber-400 p-[2px]">
              <div className="w-full h-full rounded-[10px] bg-zinc-950 flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-amber-400" />
              </div>
            </div>
            <div>
              <h1 className="text-sm font-black tracking-tight text-white leading-none group-hover:text-amber-300 transition-colors">
                Lightbox
              </h1>
              <p className="text-[10px] font-mono text-zinc-400 mt-0.5 uppercase hidden sm:block">
                64×64 P3 Canvas • {resolvedMode}
              </p>
            </div>
          </button>

          {/* Primary Navigation: Guide (Home) vs Controls */}
          <nav className="flex items-center gap-1 p-1 rounded-xl bg-zinc-900/90 border border-zinc-800">
            <button
              type="button"
              onClick={() => {
                setActiveView('home');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeView === 'home'
                  ? 'bg-zinc-800 text-amber-300 shadow'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Home</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenControls()}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeView === 'controls'
                  ? 'bg-zinc-800 text-amber-300 shadow'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Controls</span>
            </button>
          </nav>

          <div className="flex items-center gap-2">
            <span
              className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border ${
                firebaseLive
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-400'
              }`}
            >
              {firebaseLive ? (
                <>
                  <Cloud className="w-3 h-3" />
                  <span>Firestore Live</span>
                </>
              ) : (
                <>
                  <CloudOff className="w-3 h-3" />
                  <span>Simulator Mode</span>
                </>
              )}
            </span>

            <button
              onClick={() => handleApplyToDevice({ ...config, power: !config.power })}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold text-xs border transition-all ${
                config.power
                  ? 'bg-amber-400 text-zinc-950 border-amber-400 shadow-[0_0_16px_rgba(251,191,36,0.3)]'
                  : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
              }`}
              title="Toggle Lightbox Power"
            >
              <Power className="w-3.5 h-3.5" />
              <span>{config.power ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>
      </header>

      {activeView === 'home' ? (
        <HomePage onOpenControls={handleOpenControls} />
      ) : (
      <>
      {/* Main Responsive Layout: Frame Preview on Left/Top + Controls on Right/Bottom */}
      <main className="max-w-5xl mx-auto px-4 pt-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Live 64x64 Shadowbox Simulator + Quick Brightness + Voice */}
        <section className="lg:col-span-5 lg:sticky lg:top-20 space-y-5">
          <MatrixSimulator
            config={config}
            analyzer={analyzerRef.current}
            spotify={effectiveSpotify}
            albumPixels64={albumPixels64}
            mtaArrivals={mtaArrivals}
            outdoorTempF={outdoorWeather?.tempF}
            outdoorLabel={outdoorWeather?.label || weatherLabel}
            onAudioSample={setAudioFrame}
            onResolvedMode={setResolvedMode}
          />

          {/* Apply / Sync Action Card */}
          <div
            className={`p-3.5 rounded-2xl border transition-all space-y-2 ${
              hasPendingChanges
                ? 'bg-amber-400/10 border-amber-400/50 shadow-[0_0_24px_rgba(251,191,36,0.12)]'
                : applyStatus === 'applied'
                ? 'bg-emerald-500/10 border-emerald-500/40'
                : 'bg-zinc-900/75 border-zinc-800'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-white flex items-center gap-1.5">
                  {hasPendingChanges ? (
                    <>
                      <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                      <span>Previewing Unsaved Changes</span>
                    </>
                  ) : applyStatus === 'applied' ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-300">Applied to Lightbox!</span>
                    </>
                  ) : (
                    <>
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      <span className="text-zinc-300">Synced with Lightbox</span>
                    </>
                  )}
                </p>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  {hasPendingChanges
                    ? 'Tap Apply to send this preview to your LED array'
                    : 'LED array polls updates every ~2.5 seconds'}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {hasPendingChanges && (
                  <button
                    type="button"
                    onClick={handleRevertChanges}
                    className="p-2 rounded-xl bg-zinc-950 border border-zinc-700 text-zinc-300 hover:text-white transition-colors"
                    title="Revert unsaved preview changes"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                )}

                <button
                  type="button"
                  disabled={applyStatus === 'applying'}
                  onClick={() => handleApplyToDevice()}
                  className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold transition-all ${
                    hasPendingChanges
                      ? 'bg-amber-400 hover:bg-amber-300 text-zinc-950 shadow-lg'
                      : applyStatus === 'applied'
                      ? 'bg-emerald-500 text-zinc-950'
                      : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700'
                  }`}
                >
                  {applyStatus === 'applying' ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Applying...</span>
                    </>
                  ) : applyStatus === 'applied' ? (
                    <>
                      <Check className="w-3.5 h-3.5 stroke-[3]" />
                      <span>Applied</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-3.5 h-3.5" />
                      <span>{hasPendingChanges ? 'Apply to Lightbox' : 'Re-Sync'}</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {applyError && (
              <p className="text-[11px] text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-2.5 py-1.5">
                {applyError}
              </p>
            )}
          </div>

          {/* Quick Brightness Bar */}
          <div className="px-4 py-3 rounded-2xl bg-zinc-900/75 border border-zinc-800 flex items-center gap-3">
            <Sun className="w-4 h-4 text-amber-400 shrink-0" />
            <input
              type="range"
              min={5}
              max={100}
              value={config.brightness}
              onChange={(e) =>
                updateConfig({
                  power: true,
                  brightness: parseInt(e.target.value, 10),
                })
              }
              className="flex-1 lightbox-slider"
              aria-label="Master Brightness"
            />
            <span className="text-xs font-mono text-zinc-300 w-9 text-right">
              {config.brightness}%
            </span>
          </div>

          <VoiceBar config={config} onApplyPatch={updateConfig} />
        </section>

        {/* Right Column: Tabbed Wife-Friendly Controller */}
        <section className="lg:col-span-7 space-y-5">
          {/* Navigation Pills */}
          <div className="grid grid-cols-4 gap-1.5 p-1.5 rounded-2xl bg-zinc-900/90 border border-zinc-800">
            <button
              onClick={() => setActiveTab('presets')}
              className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold transition-all ${
                activeTab === 'presets'
                  ? 'bg-zinc-800 text-amber-300 shadow'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Presets</span>
            </button>

            <button
              onClick={() => setActiveTab('music')}
              className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold transition-all ${
                activeTab === 'music'
                  ? 'bg-zinc-800 text-amber-300 shadow'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Music2 className="w-3.5 h-3.5" />
              <span>Music</span>
            </button>

            <button
              onClick={() => setActiveTab('text')}
              className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold transition-all ${
                activeTab === 'text'
                  ? 'bg-zinc-800 text-amber-300 shadow'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Type className="w-3.5 h-3.5" />
              <span>Text</span>
            </button>

            <button
              onClick={() => setActiveTab('customize')}
              className={`flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-bold transition-all ${
                activeTab === 'customize'
                  ? 'bg-zinc-800 text-amber-300 shadow'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Customize</span>
            </button>
          </div>

          {activeTab === 'presets' && (
            <PresetGrid
              presets={allPresets}
              activePresetId={config.activePresetId}
              currentConfig={config}
              onSelectPreset={handleSelectPreset}
              onSaveCustomPreset={handleSaveCustomPreset}
              onDeleteCustomPreset={handleDeleteCustomPreset}
            />
          )}

          {activeTab === 'music' && (
            <MusicPanel
              config={config}
              audioFrame={audioFrame}
              audioMode={audioMode}
              spotify={effectiveSpotify}
              spotifyConnected={spotifyConnected}
              spotifyAccounts={spotifyAccounts}
              spotifyError={spotifyError}
              onSpotifyAccountsChanged={(remaining) => {
                setSpotifyAccounts(remaining);
                setSpotifyConnected(remaining.length > 0);
                setSpotifyError(null);
                if (remaining.length === 0) {
                  setLiveSpotify(null);
                  setAlbumPixels64(null);
                }
              }}
              micError={micError}
              onUpdateConfig={updateConfig}
              onStartMic={handleStartMic}
              onSetAudioMode={handleSetAudioMode}
              onNextDemoTrack={() => setDemoTrackIdx((i) => i + 1)}
              onToggleDemoPlay={() => setDemoPlaying((p) => !p)}
            />
          )}

          {activeTab === 'text' && (
            <TextPanel config={config} onUpdateConfig={updateConfig} />
          )}

          {activeTab === 'customize' && (
            <CustomizerPanel
              config={config}
              mtaArrivals={mtaArrivals}
              mtaIsLive={mtaIsLive}
              outdoorWeather={outdoorWeather}
              deviceTelemetry={deviceTelemetry}
              pendingOta={pendingOta}
              latestManifest={latestManifest}
              otaBusy={otaBusy}
              onUpdateConfig={updateConfig}
              onTriggerCloudOta={handleTriggerCloudOta}
              onCancelCloudOta={handleCancelCloudOta}
              onRefreshManifest={fetchFirmwareManifest}
            />
          )}
        </section>
      </main>

      {/* Mobile Sticky Apply Bar when scrolled into tabs with unsaved changes */}
      {hasPendingChanges && (
        <div className="fixed bottom-4 inset-x-4 z-40 lg:hidden">
          <div className="max-w-md mx-auto p-2.5 rounded-2xl bg-zinc-950/95 backdrop-blur-xl border border-amber-400/50 shadow-[0_12px_40px_rgba(0,0,0,0.85)] flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-amber-200 pl-2">
              Unsaved preview changes
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleRevertChanges}
                className="px-2.5 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-xs font-semibold text-zinc-300"
              >
                Revert
              </button>
              <button
                type="button"
                disabled={applyStatus === 'applying'}
                onClick={() => handleApplyToDevice()}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-400 text-zinc-950 font-extrabold text-xs shadow"
              >
                {applyStatus === 'applying' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>Apply</span>
              </button>
            </div>
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
};

export default App;
