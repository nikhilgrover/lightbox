import React, { useState } from 'react';
import {
  AudioFrame,
  LightboxConfig,
  MusicStyle,
  SpotifyLinkedAccount,
  SpotifyTrackState,
} from '../types/lightbox';
import {
  Disc3,
  Mic,
  MicOff,
  Music2,
  Plus,
  Radio,
  SkipForward,
  Sparkles,
  UserCheck,
  Volume2,
  X,
} from 'lucide-react';
import {
  disconnectSpotifyAccount,
  isSpotifyConfigured,
  startSpotifyLogin,
} from '../services/spotifyService';

interface MusicPanelProps {
  config: LightboxConfig;
  audioFrame: AudioFrame;
  audioMode: 'off' | 'mic' | 'demo_beat';
  spotify: SpotifyTrackState | null;
  spotifyConnected: boolean;
  spotifyAccounts: SpotifyLinkedAccount[];
  spotifyError: string | null;
  onSpotifyAccountsChanged: (accounts: SpotifyLinkedAccount[]) => void;
  micError: string | null;
  onUpdateConfig: (patch: Partial<LightboxConfig>) => void;
  onStartMic: () => void;
  onSetAudioMode: (mode: 'off' | 'demo_beat') => void;
  onNextDemoTrack: () => void;
  onToggleDemoPlay: () => void;
}

const MUSIC_STYLES: { id: MusicStyle; label: string; desc: string }[] = [
  { id: 'audio_waves', label: 'Audio Horizon', desc: 'Flowing bass & mid waves' },
  { id: 'album_eq', label: 'Album Art + EQ', desc: 'Cover art & bottom EQ' },
  { id: 'spectrum', label: '16-Band Spectrum', desc: 'Classic peak-hold bars' },
  { id: 'radial', label: 'Radial Pulse', desc: 'Concentric beat rings' },
  { id: 'beat_aurora', label: 'Beat Aurora', desc: 'Rhythm-driven curtains' },
];

export const MusicPanel: React.FC<MusicPanelProps> = ({
  config,
  audioFrame,
  audioMode,
  spotify,
  spotifyConnected,
  spotifyAccounts,
  spotifyError,
  onSpotifyAccountsChanged,
  micError,
  onUpdateConfig,
  onStartMic,
  onSetAudioMode,
  onNextDemoTrack,
  onToggleDemoPlay,
}) => {
  const spotifyReady = isSpotifyConfigured();
  const [removingId, setRemovingId] = useState<string | null>(null);

  const handleRemoveAccount = async (accountId?: string) => {
    setRemovingId(accountId || '__all__');
    try {
      const remaining = await disconnectSpotifyAccount(accountId);
      onSpotifyAccountsChanged(remaining);
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Speaker-Agnostic Multi-Account Spotify Sync Card */}
      <div className="p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <Music2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs font-bold text-white">Spotify Sync (Household)</h3>
              <p className="text-[11px] text-zinc-400 truncate">
                {spotifyConnected
                  ? spotify?.isPlaying
                    ? `Playing on ${spotify.deviceName}${spotify.accountName ? ` • ${spotify.accountName}` : ''}`
                    : spotifyAccounts.length > 1
                    ? `${spotifyAccounts.length} accounts linked • Whichever plays drives Lightbox`
                    : 'Connected • Waiting for music to play'
                  : 'Reacts to room audio automatically • Link Spotify for album art & colors'}
              </p>
            </div>
          </div>

          {spotifyReady ? (
            <button
              onClick={() => startSpotifyLogin()}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl font-bold text-xs transition-colors shrink-0 ${
                spotifyConnected
                  ? 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/35'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-zinc-950'
              }`}
              title={
                spotifyConnected
                  ? 'Add another household Spotify account'
                  : 'Link your Spotify account'
              }
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{spotifyConnected ? 'Add Account' : 'Link Spotify'}</span>
            </button>
          ) : (
            <span className="px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-[10px] font-mono text-zinc-400 shrink-0">
              Demo Mode
            </span>
          )}
        </div>

        {/* Linked Household Spotify Accounts */}
        {spotifyAccounts.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            {spotifyAccounts.map((acct) => {
              const isActivePlayer =
                spotify?.source === 'spotify_live' &&
                spotify.isPlaying &&
                spotify.accountId === acct.id;
              return (
                <span
                  key={acct.id}
                  className={`inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                    isActivePlayer
                      ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                      : 'bg-zinc-950/90 border-zinc-800 text-zinc-300'
                  }`}
                >
                  <UserCheck
                    className={`w-3 h-3 ${
                      isActivePlayer ? 'text-emerald-400' : 'text-zinc-500'
                    }`}
                  />
                  <span className="max-w-[140px] truncate">{acct.displayName}</span>
                  {isActivePlayer && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  )}
                  <button
                    type="button"
                    disabled={removingId === acct.id}
                    onClick={() => handleRemoveAccount(acct.id)}
                    className="p-0.5 rounded-full text-zinc-500 hover:text-rose-300 hover:bg-zinc-800 transition-colors disabled:opacity-40"
                    title={`Unlink ${acct.displayName}`}
                    aria-label={`Unlink ${acct.displayName}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              );
            })}
          </div>
        )}

        {spotifyError && (
          <p className="text-[11px] text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-2.5 py-1.5">
            {spotifyError}
          </p>
        )}

        {/* Active Track Strip */}
        {spotify && (
          <div className="p-3 rounded-xl bg-zinc-950/90 border border-zinc-800/80 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-10 h-10 rounded-lg shrink-0 flex items-center justify-center border border-white/10"
                style={{
                  background: spotify.extractedPalette
                    ? `linear-gradient(135deg, ${spotify.extractedPalette[0]}, ${spotify.extractedPalette[1]}, ${spotify.extractedPalette[2]})`
                    : '#27272a',
                }}
              >
                <Disc3
                  className={`w-5 h-5 text-white/90 ${spotify.isPlaying ? 'animate-spin' : ''}`}
                  style={{ animationDuration: '5s' }}
                />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">{spotify.title}</p>
                <p className="text-[11px] text-zinc-400 truncate">
                  {spotify.artist}
                  {spotify.album ? ` • ${spotify.album}` : ''}
                </p>
              </div>
            </div>

            {spotify.source === 'demo' && (
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={onToggleDemoPlay}
                  className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[11px] font-semibold text-zinc-200"
                >
                  {spotify.isPlaying ? 'Pause' : 'Play'}
                </button>
                <button
                  onClick={onNextDemoTrack}
                  className="p-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                  title="Next demo track & album palette"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Album Art Auto-Palette & Smart Auto Toggles */}
        <label className="flex items-center justify-between pt-1 cursor-pointer">
          <div className="flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span className="text-xs text-zinc-300">Auto-match colors from album cover</span>
          </div>
          <input
            type="checkbox"
            checked={config.useAlbumPalette}
            onChange={(e) => onUpdateConfig({ useAlbumPalette: e.target.checked })}
            className="w-4 h-4 accent-amber-400 rounded"
          />
        </label>

        <label className="flex items-center justify-between cursor-pointer">
          <div className="flex items-center gap-2">
            <Radio className="w-3.5 h-3.5 text-emerald-400" />
            <span className="text-xs text-zinc-300">Auto-switch to Music Mode when Spotify plays</span>
          </div>
          <input
            type="checkbox"
            checked={config.schedule.autoMusicOnSpotify}
            onChange={(e) =>
              onUpdateConfig({
                schedule: {
                  ...config.schedule,
                  autoMusicOnSpotify: e.target.checked,
                },
              })
            }
            className="w-4 h-4 accent-emerald-400 rounded"
          />
        </label>
      </div>

      {/* Live Room Audio FFT (Works with Any Speaker!) */}
      <div className="p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-xs font-bold text-white">Room Audio FFT (Works with Any Speaker)</h3>
            <p className="text-[11px] text-zinc-400">
              Hardware uses built-in dual mics • Preview below with your browser mic or demo beat
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          <button
            onClick={onStartMic}
            className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-bold border transition-all ${
              audioMode === 'mic'
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
            }`}
          >
            <Mic className="w-3.5 h-3.5" />
            <span>Live Mic</span>
          </button>

          <button
            onClick={() => onSetAudioMode('demo_beat')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-bold border transition-all ${
              audioMode === 'demo_beat'
                ? 'bg-amber-400/20 border-amber-400 text-amber-300'
                : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
            }`}
          >
            <Radio className="w-3.5 h-3.5" />
            <span>Demo Beat</span>
          </button>

          <button
            onClick={() => onSetAudioMode('off')}
            className={`flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl text-xs font-bold border transition-all ${
              audioMode === 'off'
                ? 'bg-zinc-800 border-zinc-600 text-white'
                : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'
            }`}
          >
            <MicOff className="w-3.5 h-3.5" />
            <span>Silent</span>
          </button>
        </div>

        {micError && (
          <p className="text-[11px] text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-lg px-2.5 py-1.5">
            {micError}
          </p>
        )}

        {/* Live 16-Band FFT Visualizer Strip */}
        <div className="h-12 px-2.5 py-2 rounded-xl bg-zinc-950 border border-zinc-800/80 flex items-end gap-1">
          {audioFrame.bands.map((val, i) => (
            <div
              key={i}
              className="flex-1 rounded-t-sm transition-all duration-75"
              style={{
                height: `${Math.max(8, Math.round(val * 100))}%`,
                backgroundColor:
                  i < 4 ? '#f59e0b' : i < 10 ? '#ec4899' : '#38bdf8',
              }}
            />
          ))}
        </div>

        {/* Reactivity Slider */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-zinc-300">
              <Volume2 className="w-3.5 h-3.5 text-amber-400" />
              Audio Sensitivity
            </span>
            <span className="font-mono text-zinc-400">
              {Math.round(config.audioSensitivity * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0.3}
            max={2.4}
            step={0.05}
            value={config.audioSensitivity}
            onChange={(e) => onUpdateConfig({ audioSensitivity: parseFloat(e.target.value) })}
            className="w-full lightbox-slider"
          />
        </div>
      </div>

      {/* Music Visualizer Style Picker */}
      <div className="space-y-2">
        <h3 className="text-xs font-bold text-white">Music Visualizer Style</h3>
        <div className="grid grid-cols-2 gap-2">
          {MUSIC_STYLES.map((style) => {
            const active = config.mode === 'music' && config.musicStyle === style.id;
            return (
              <button
                key={style.id}
                onClick={() =>
                  onUpdateConfig({
                    power: true,
                    mode: 'music',
                    musicStyle: style.id,
                    activePresetId: null,
                  })
                }
                className={`p-3 rounded-xl border text-left transition-all ${
                  active
                    ? 'bg-amber-400/15 border-amber-400/60 text-white'
                    : 'bg-zinc-900/60 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <p className="text-xs font-bold">{style.label}</p>
                <p className="text-[11px] text-zinc-400 mt-0.5">{style.desc}</p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
