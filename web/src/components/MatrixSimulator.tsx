import React, { useEffect, useRef, useState } from 'react';
import { Eye, Layers, Sparkles } from 'lucide-react';
import {
  AudioFrame,
  DisplayMode,
  LightboxConfig,
  MtaArrivalItem,
  SpotifyTrackState,
} from '../types/lightbox';
import { MatrixRenderer } from '../engine/matrixRenderer';
import { LightboxAudioAnalyzer } from '../engine/audioAnalyzer';

type DiffuserView = 'diffuser_film' | 'smoked_glass' | 'raw_leds';

interface MatrixSimulatorProps {
  config: LightboxConfig;
  analyzer: LightboxAudioAnalyzer;
  spotify: SpotifyTrackState | null;
  albumPixels64: Uint8ClampedArray | null;
  mtaArrivals: MtaArrivalItem[];
  outdoorTempF?: number;
  outdoorLabel?: string;
  onAudioSample: (frame: AudioFrame) => void;
  onResolvedMode: (mode: Exclude<DisplayMode, 'smart_auto'>) => void;
}

export const MatrixSimulator: React.FC<MatrixSimulatorProps> = ({
  config,
  analyzer,
  spotify,
  albumPixels64,
  mtaArrivals,
  outdoorTempF,
  outdoorLabel,
  onAudioSample,
  onResolvedMode,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<MatrixRenderer>(new MatrixRenderer());
  const [diffuserView, setDiffuserView] = useState<DiffuserView>('diffuser_film');
  const [fps, setFps] = useState(60);

  // Store latest props in refs so the 60fps rAF loop never restarts on slider drag
  const latestRef = useRef({
    config,
    spotify,
    albumPixels64,
    mtaArrivals,
    outdoorTempF,
    outdoorLabel,
    diffuserView,
    onAudioSample,
    onResolvedMode,
  });
  latestRef.current = {
    config,
    spotify,
    albumPixels64,
    mtaArrivals,
    outdoorTempF,
    outdoorLabel,
    diffuserView,
    onAudioSample,
    onResolvedMode,
  };

  useEffect(() => {
    let rafId = 0;
    let frames = 0;
    let lastFpsTick = performance.now();
    let lastAudioEmit = 0;
    let lastMode: string = '';

    const drawLoop = (now: number) => {
      const {
        config: cfg,
        spotify: sp,
        albumPixels64: albumPx,
        mtaArrivals: mta,
        outdoorTempF: outTemp,
        outdoorLabel: outLbl,
        diffuserView: view,
        onAudioSample: emitAudio,
        onResolvedMode: emitMode,
      } = latestRef.current;

      const audio = analyzer.sample(now, cfg.audioSensitivity);
      if (now - lastAudioEmit > 50) {
        emitAudio(audio);
        lastAudioEmit = now;
      }

      const { pixels, resolvedMode } = rendererRef.current.render({
        nowMs: Date.now(),
        config: cfg,
        audio,
        spotify: sp,
        albumPixels64: albumPx,
        mtaArrivals: mta,
        outdoorTempF: outTemp,
        outdoorLabel: outLbl,
      });

      if (resolvedMode !== lastMode) {
        lastMode = resolvedMode;
        emitMode(resolvedMode);
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const size = canvas.width; // 384px -> 6px per LED pixel
          const cell = size / 64;

          ctx.fillStyle = view === 'smoked_glass' ? '#040507' : '#08090d';
          ctx.fillRect(0, 0, size, size);

          const pad = view === 'raw_leds' ? 1.15 : view === 'smoked_glass' ? 0.45 : 0.25;
          const drawSize = cell - pad * 2;

          for (let y = 0; y < 64; y++) {
            for (let x = 0; x < 64; x++) {
              const i = (y * 64 + x) * 3;
              const r = pixels[i];
              const g = pixels[i + 1];
              const b = pixels[i + 2];
              if (r + g + b < 4) continue;

              ctx.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`;
              if (view === 'raw_leds') {
                ctx.beginPath();
                ctx.arc(
                  x * cell + cell / 2,
                  y * cell + cell / 2,
                  drawSize / 2,
                  0,
                  Math.PI * 2
                );
                ctx.fill();
              } else {
                ctx.fillRect(x * cell + pad, y * cell + pad, drawSize, drawSize);
              }
            }
          }
        }
      }

      frames++;
      if (now - lastFpsTick >= 1000) {
        setFps(frames);
        frames = 0;
        lastFpsTick = now;
      }

      rafId = requestAnimationFrame(drawLoop);
    };

    rafId = requestAnimationFrame(drawLoop);
    return () => cancelAnimationFrame(rafId);
  }, [analyzer]);

  const glowColor = config.power ? config.palette[1] : '#18181b';

  return (
    <div className="flex flex-col items-center">
      {/* Physical 8" x 8" Matte-Black Shadowbox Frame Preview */}
      <div className="relative group">
        {/* Ambient wall-wash aura */}
        <div
          className="absolute -inset-6 rounded-3xl blur-3xl opacity-35 transition-colors duration-700 pointer-events-none"
          style={{ backgroundColor: glowColor }}
        />

        {/* Shadowbox outer wooden/matte frame */}
        <div className="relative p-3.5 sm:p-4 rounded-2xl bg-gradient-to-br from-zinc-800 via-zinc-900 to-black border border-zinc-700/80 shadow-[0_24px_60px_rgba(0,0,0,0.85)]">
          {/* Inner 0.25" matte-black foam mat around the 7.5"x7.5" P3 LED panel */}
          <div className="p-2 rounded-lg bg-[#050608] border border-zinc-800/90 shadow-inner relative overflow-hidden">
            <canvas
              ref={canvasRef}
              width={384}
              height={384}
              className={`w-[280px] h-[280px] sm:w-[340px] sm:h-[340px] rounded-sm block transition-all duration-300 ${
                diffuserView === 'diffuser_film'
                  ? 'blur-[0.65px] contrast-105 saturate-110'
                  : diffuserView === 'smoked_glass'
                  ? 'blur-[0.35px] contrast-125 brightness-95'
                  : ''
              }`}
            />

            {/* Subtle glass reflection sheen */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/[0.02] to-white/[0.06] rounded-lg" />
          </div>
        </div>
      </div>

      {/* Simulator Optics Switcher & Live Telemetry */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5 text-[11px]">
        <button
          onClick={() => setDiffuserView('diffuser_film')}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-full border transition-colors ${
            diffuserView === 'diffuser_film'
              ? 'bg-amber-400/15 border-amber-400/40 text-amber-300 font-semibold'
              : 'bg-zinc-900/80 border-zinc-800 text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Sparkles className="w-3 h-3" />
          <span>Diffuser Film</span>
        </button>

        <button
          onClick={() => setDiffuserView('smoked_glass')}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-full border transition-colors ${
            diffuserView === 'smoked_glass'
              ? 'bg-amber-400/15 border-amber-400/40 text-amber-300 font-semibold'
              : 'bg-zinc-900/80 border-zinc-800 text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Layers className="w-3 h-3" />
          <span>Smoked Glass</span>
        </button>

        <button
          onClick={() => setDiffuserView('raw_leds')}
          className={`flex items-center gap-1 px-2.5 py-1 rounded-full border transition-colors ${
            diffuserView === 'raw_leds'
              ? 'bg-amber-400/15 border-amber-400/40 text-amber-300 font-semibold'
              : 'bg-zinc-900/80 border-zinc-800 text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Eye className="w-3 h-3" />
          <span>Raw P3 LEDs</span>
        </button>

        <span className="px-2 py-1 rounded-full bg-zinc-900/80 border border-zinc-800 text-zinc-500 font-mono">
          64×64 • {fps} FPS
        </span>
      </div>
    </div>
  );
};
