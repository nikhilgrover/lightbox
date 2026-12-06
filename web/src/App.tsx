import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Cloud,
  CloudOff,
  Music2,
  Power,
  Sliders,
  Sparkles,
  Sun,
  Type,
} from 'lucide-react';
import {
  AudioFrame,
  DisplayMode,
  LightboxConfig,
  LightboxPreset,
  MtaArrivalItem,
  SpotifyTrackState,
} from './types/lightbox';
import {
  BUILT_IN_PRESETS,
  DEFAULT_CONFIG,
  DEMO_SPOTIFY_TRACKS,
} from './data/presets';
import { LightboxAudioAnalyzer } from './engine/audioAnalyzer';
import {
  deleteCloudPreset,
  isFirebaseConfigured,
  loadLocalConfig,
  loadLocalCustomPresets,
  pushDeviceConfig,
  saveCloudPreset,
  saveLocalCustomPresets,
  subscribeToDeviceConfig,
} from './services/firebase';
import { fetchLiveMtaArrivals, getFallbackMtaArrivals } from './services/mtaService';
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
  const [customPresets, setCustomPresets] = useState<LightboxPreset[]>(() =>
    loadLocalCustomPresets()
  );
  const [activeTab, setActiveTab] = useState<TabKey>('presets');
  const [resolvedMode, setResolvedMode] =
    useState<Exclude<DisplayMode, 'smart_auto'>>('art');

  // Audio state
  const analyzerRef = useRef<LightboxAudioAnalyzer>(new LightboxAudioAnalyzer());
  const [audioMode, setAudioMode] = useState<'off' | 'mic' | 'demo_beat'>('demo_beat');
  const [audioFrame, setAudioFrame] = useState<AudioFrame>(EMPTY_AUDIO);
  const [micError, setMicError] = useState<string | null>(null);

  // Spotify state (live API if linked, otherwise Echo Dot demo tracks)
  const [demoTrackIdx, setDemoTrackIdx] = useState(0);
  const [demoPlaying, setDemoPlaying] = useState(true);
  const [liveSpotify, setLiveSpotify] = useState<SpotifyTrackState | null>(null);
  const [albumPixels64, setAlbumPixels64] = useState<Uint8ClampedArray | null>(null);

  // MTA Subway state
  const [mtaArrivals, setMtaArrivals] = useState<MtaArrivalItem[]>(() =>
    getFallbackMtaArrivals(DEFAULT_CONFIG.mta)
  );
  const [mtaIsLive, setMtaIsLive] = useState(false);

  const firebaseLive = isFirebaseConfigured();

  const effectiveSpotify: SpotifyTrackState | null = useMemo(() => {
    if (liveSpotify) return liveSpotify;
    const demo = DEMO_SPOTIFY_TRACKS[demoTrackIdx % DEMO_SPOTIFY_TRACKS.length];
    return { ...demo, isPlaying: demoPlaying };
  }, [liveSpotify, demoTrackIdx, demoPlaying]);

  const allPresets = useMemo(
    () => [...BUILT_IN_PRESETS, ...customPresets],
    [customPresets]
  );

  // Persist & push config updates to Firestore (or localStorage in simulator mode)
  const updateConfig = useCallback((patch: Partial<LightboxConfig>) => {
    setConfig((prev) => {
      const next: LightboxConfig = {
        ...prev,
        ...patch,
        updatedAt: Date.now(),
      };
      pushDeviceConfig(next).catch(() => {});
      return next;
    });
  }, []);

  // Real-time Firestore listener when Firebase is configured
  useEffect(() => {
    return subscribeToDeviceConfig((remotePatch) => {
      setConfig((prev) => {
        if ((remotePatch.updatedAt || 0) <= prev.updatedAt) return prev;
        return { ...prev, ...remotePatch };
      });
    });
  }, []);

  // Handle Spotify PKCE OAuth redirect & poll active playback
  useEffect(() => {
    handleSpotifyCallbackIfPresent().catch(() => {});

    let cancelled = false;
    const poll = async () => {
      const result = await fetchSpotifyCurrentlyPlaying();
      if (!cancelled && result) {
        setLiveSpotify(result.track);
        setAlbumPixels64(result.pixels64);
      }
    };
    poll();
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

  return (
    <div className="min-h-screen bg-[#090b10] text-zinc-100 pb-14">
      {/* Top App Bar */}
      <header className="sticky top-0 z-30 backdrop-blur-xl bg-[#090b10]/85 border-b border-zinc-900">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-sky-400 via-purple-500 to-amber-400 p-[2px]">
              <div className="w-full h-full rounded-[10px] bg-zinc-950 flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-amber-400" />
              </div>
            </div>
            <div>
              <h1 className="text-sm font-black tracking-tight text-white leading-none">
                Lightbox
              </h1>
              <p className="text-[10px] font-mono text-zinc-400 mt-0.5 uppercase">
                64×64 P3 Canvas • {resolvedMode}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border ${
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
              onClick={() => updateConfig({ power: !config.power })}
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
            onAudioSample={setAudioFrame}
            onResolvedMode={setResolvedMode}
          />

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
              onUpdateConfig={updateConfig}
            />
          )}
        </section>
      </main>
    </div>
  );
};

export default App;
