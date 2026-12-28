import {
  ArtPattern,
  AudioFrame,
  DisplayMode,
  LightboxConfig,
  MtaArrivalItem,
  SpotifyTrackState,
} from '../types/lightbox';
import { hexToRgb, RGB, samplePalette3, scaleRgb } from './colorUtils';
import {
  drawFilledCircle,
  drawStyledText,
  drawText3x5,
  drawText5x7,
  getStyledFontMetrics,
  measureStyledTextWidth,
  setPixel,
} from './pixelFont';

export interface RenderContext {
  nowMs: number;
  config: LightboxConfig;
  audio: AudioFrame;
  spotify: SpotifyTrackState | null;
  albumPixels64: Uint8ClampedArray | null;
  mtaArrivals: MtaArrivalItem[];
  outdoorTempF?: number;
  outdoorLabel?: string;
}

export function resolveEffectiveMode(
  config: LightboxConfig,
  spotify: SpotifyTrackState | null,
  now: Date
): Exclude<DisplayMode, 'smart_auto'> {
  // Global auto-switch: whenever live Spotify plays and autoMusicOnSpotify is enabled,
  // switch from any mode into Music Mode (and return automatically when paused).
  if (
    config.schedule.autoMusicOnSpotify &&
    spotify?.isPlaying &&
    (spotify.source === 'spotify_live' || config.mode === 'smart_auto')
  ) {
    return 'music';
  }

  if (config.mode !== 'smart_auto') {
    return config.mode;
  }

  // Priority 2: Morning commute MTA window on weekdays
  const day = now.getDay();
  const hour = now.getHours();
  if (
    config.schedule.commuteMtaEnabled &&
    day >= 1 &&
    day <= 5 &&
    hour >= config.schedule.commuteStartHour &&
    hour < config.schedule.commuteEndHour
  ) {
    return 'mta';
  }

  // Default: Ambient Art
  return 'art';
}

export function resolveEffectiveBrightness(config: LightboxConfig, now: Date): number {
  if (!config.power) return 0;
  let br = config.brightness;
  if (config.schedule.nightDimEnabled) {
    const h = now.getHours();
    const { nightStartHour, nightEndHour, nightBrightness } = config.schedule;
    const isNight =
      nightStartHour > nightEndHour
        ? h >= nightStartHour || h < nightEndHour
        : h >= nightStartHour && h < nightEndHour;
    if (isNight) {
      br = Math.min(br, nightBrightness);
    }
  }
  return Math.max(0, Math.min(100, br)) / 100;
}

/**
 * Pixel-accurate 64x64 RGB LED Matrix renderer with stateful fire/rain buffers
 * and smooth 750ms crossfade between modes/presets.
 */
export class MatrixRenderer {
  private currentBuf = new Uint8ClampedArray(64 * 64 * 3);
  private prevBuf = new Uint8ClampedArray(64 * 64 * 3);
  private outputBuf = new Uint8ClampedArray(64 * 64 * 3);

  private lastSignature = '';
  private transitionStartMs = 0;
  private readonly transitionDurationMs = 750;

  // Persistent particle states for fireplace & pixel rain
  private fireHeat = new Float32Array(64 * 64);
  private rainDrops = Array.from({ length: 42 }, (_, i) => ({
    x: (i * 19) % 64,
    y: (i * 7.3) % 64,
    speed: 0.35 + ((i * 13) % 10) * 0.08,
    len: 5 + (i % 7),
  }));
  private peakHold = new Float32Array(16);

  render(ctx: RenderContext): {
    pixels: Uint8ClampedArray;
    resolvedMode: Exclude<DisplayMode, 'smart_auto'>;
  } {
    const now = new Date(ctx.nowMs);
    const resolvedMode = resolveEffectiveMode(ctx.config, ctx.spotify, now);
    const sig = `${ctx.config.power}-${resolvedMode}-${ctx.config.artPattern}-${ctx.config.musicStyle}-${ctx.config.clockStyle}-${ctx.config.text.backdrop}-${ctx.config.activePresetId}`;

    if (this.lastSignature && sig !== this.lastSignature) {
      this.prevBuf.set(this.outputBuf);
      this.transitionStartMs = ctx.nowMs;
    }
    this.lastSignature = sig;

    // Choose active 3-color palette (optionally auto-synced from Spotify album art!)
    const activeHexPalette =
      resolvedMode === 'music' &&
      ctx.config.useAlbumPalette &&
      ctx.spotify?.extractedPalette
        ? ctx.spotify.extractedPalette
        : ctx.config.palette;

    const palette: [RGB, RGB, RGB] = [
      hexToRgb(activeHexPalette[0]),
      hexToRgb(activeHexPalette[1]),
      hexToRgb(activeHexPalette[2]),
    ];

    this.currentBuf.fill(0);

    if (ctx.config.power) {
      switch (resolvedMode) {
        case 'art':
          this.renderArt(ctx.config.artPattern, ctx.nowMs, ctx.config.speed, ctx.config.scale, palette);
          break;
        case 'music':
          this.renderMusic(ctx, palette);
          break;
        case 'clock':
          this.renderClock(ctx, palette, now);
          break;
        case 'mta':
          this.renderMta(ctx, now);
          break;
        case 'text':
          this.renderText(ctx, palette);
          break;
      }
    }

    // Apply brightness scaling
    const brightness = resolveEffectiveBrightness(ctx.config, now);
    // Gentle gamma curve so dimmed visuals keep rich color
    const brFactor = ctx.config.power ? 0.14 + brightness * 0.86 : 0;

    // Crossfade transition
    const elapsed = ctx.nowMs - this.transitionStartMs;
    const blend =
      this.transitionStartMs > 0 && elapsed < this.transitionDurationMs
        ? elapsed / this.transitionDurationMs
        : 1;
    // Smoothstep easing
    const ease = blend * blend * (3 - 2 * blend);

    for (let i = 0; i < this.outputBuf.length; i++) {
      const target = this.currentBuf[i] * brFactor;
      this.outputBuf[i] =
        ease >= 0.999 ? target : this.prevBuf[i] * (1 - ease) + target * ease;
    }

    return { pixels: this.outputBuf, resolvedMode };
  }

  private renderArt(
    pattern: ArtPattern,
    nowMs: number,
    speed: number,
    scale: number,
    palette: [RGB, RGB, RGB]
  ) {
    const t = (nowMs / 1000) * speed;
    const s = Math.max(0.35, scale);

    if (pattern === 'waves') {
      // Multi-layered interference ocean swells with luminous crests
      for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
          const nx = (x / 64) * 2 * Math.PI * s;
          const ny = y / 64;

          const w1 = Math.sin(nx * 1.2 + t * 1.1) * 0.11;
          const w2 = Math.sin(nx * 2.1 - t * 0.75 + 1.4) * 0.065;
          const w3 = Math.cos(nx * 0.7 + ny * 3.0 + t * 0.5) * 0.05;
          const waveY = ny + w1 + w2 + w3;

          // Layered wave ridges
          const bands = Math.sin(waveY * Math.PI * 3.8 - t * 0.4) * 0.5 + 0.5;
          const crest = Math.pow(bands, 2.2);
          const depth = 0.25 + 0.75 * (1 - ny * 0.55);
          const rgb = samplePalette3(palette, Math.min(1, crest * 0.82 + (1 - ny) * 0.24));
          setPixel(this.currentBuf, x, y, scaleRgb(rgb, depth));
        }
      }
      return;
    }

    if (pattern === 'aurora') {
      // Vertical shimmering aurora curtains over deep night sky
      for (let y = 0; y < 64; y++) {
        const ny = y / 64;
        for (let x = 0; x < 64; x++) {
          const nx = (x / 64) * s;
          const curtain =
            Math.sin(nx * 5.2 + t * 0.7 + Math.sin(ny * 2.5 - t * 0.4) * 1.3) * 0.5 + 0.5;
          const ribbon =
            Math.sin(nx * 9.0 - t * 1.1 + ny * 1.8) * 0.5 + 0.5;
          const verticalEnv = Math.exp(-Math.pow((ny - 0.42 + curtain * 0.16) * 2.8, 2));
          const intensity = (curtain * 0.65 + ribbon * 0.35) * verticalEnv;
          const colorPos = Math.min(1, 0.15 + intensity * 0.95);
          const rgb = samplePalette3(palette, colorPos);
          // Subtle starfield twinkles near top
          const starHash = ((x * 374761393 + y * 668265263) ^ (x * y)) & 1023;
          const star = ny < 0.45 && starHash === 7 ? 0.55 + 0.45 * Math.sin(t * 3 + x) : 0;
          setPixel(this.currentBuf, x, y, [
            Math.min(255, rgb[0] * (0.18 + intensity * 1.1) + star * 210),
            Math.min(255, rgb[1] * (0.18 + intensity * 1.1) + star * 225),
            Math.min(255, rgb[2] * (0.22 + intensity * 1.1) + star * 255),
          ]);
        }
      }
      return;
    }

    if (pattern === 'plasma') {
      for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
          const u = (x / 16) * s;
          const v = (y / 16) * s;
          const p1 = Math.sin(u + t);
          const p2 = Math.sin(v * 1.1 - t * 0.8);
          const p3 = Math.sin((u + v) * 0.8 + t * 0.6);
          const dist = Math.hypot(u - 2 * s + Math.sin(t * 0.5), v - 2 * s + Math.cos(t * 0.4));
          const p4 = Math.sin(dist * 1.8 - t * 1.2);
          const val = (p1 + p2 + p3 + p4) * 0.125 + 0.5;
          setPixel(this.currentBuf, x, y, samplePalette3(palette, val));
        }
      }
      return;
    }

    if (pattern === 'lava') {
      // Smooth metaball lava lamp
      const blobs = [
        { x: 32 + Math.sin(t * 0.6) * 16, y: 32 + Math.cos(t * 0.45) * 18, r: 12 * s },
        { x: 32 + Math.cos(t * 0.5 + 1.2) * 18, y: 32 + Math.sin(t * 0.7) * 16, r: 11 * s },
        { x: 32 + Math.sin(t * 0.8 + 2.5) * 14, y: 32 + Math.cos(t * 0.55 + 1) * 20, r: 10 * s },
        { x: 32 + Math.cos(t * 0.4 + 4.0) * 17, y: 32 + Math.sin(t * 0.65 + 2) * 14, r: 13 * s },
      ];
      for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
          let field = 0;
          for (const b of blobs) {
            const dx = x - b.x;
            const dy = y - b.y;
            field += (b.r * b.r) / (dx * dx + dy * dy + 16);
          }
          const v = Math.min(1, Math.pow(field * 0.48, 1.35));
          const rgb = samplePalette3(palette, v);
          setPixel(this.currentBuf, x, y, scaleRgb(rgb, 0.25 + v * 0.85));
        }
      }
      return;
    }

    if (pattern === 'fireplace') {
      // Classic cellular heat-diffusion cozy fire
      for (let x = 0; x < 64; x++) {
        const flicker =
          0.65 +
          0.35 * Math.sin(t * 7.5 + x * 0.45) * Math.cos(t * 4.2 - x * 0.23) +
          (Math.random() - 0.5) * 0.35;
        this.fireHeat[63 * 64 + x] = Math.max(0.25, Math.min(1, flicker));
      }
      for (let y = 0; y < 63; y++) {
        for (let x = 0; x < 64; x++) {
          const left = this.fireHeat[(y + 1) * 64 + ((x + 63) & 63)];
          const mid = this.fireHeat[(y + 1) * 64 + x];
          const right = this.fireHeat[(y + 1) * 64 + ((x + 1) & 63)];
          const below = this.fireHeat[Math.min(63, y + 2) * 64 + x];
          const cooling = 0.017 + (1 - y / 64) * 0.014;
          const next = Math.max(0, (left + mid * 2 + right + below) / 5 - cooling);
          this.fireHeat[y * 64 + x] = next;
          const rgb = samplePalette3(palette, next);
          setPixel(this.currentBuf, x, y, scaleRgb(rgb, Math.min(1, next * 1.45)));
        }
      }
      return;
    }

    if (pattern === 'rain') {
      // Calm digital rain streaks over tinted midnight backdrop
      for (let y = 0; y < 64; y++) {
        const bg = scaleRgb(palette[0], 0.35 + (y / 64) * 0.25);
        for (let x = 0; x < 64; x++) {
          setPixel(this.currentBuf, x, y, bg);
        }
      }
      for (const drop of this.rainDrops) {
        drop.y = (drop.y + drop.speed * speed * 0.9) % (64 + drop.len);
        for (let k = 0; k < drop.len; k++) {
          const py = Math.floor(drop.y - k);
          if (py >= 0 && py < 64) {
            const fade = 1 - k / drop.len;
            const rgb = k === 0 ? palette[2] : samplePalette3(palette, 0.35 + fade * 0.55);
            setPixel(this.currentBuf, drop.x, py, scaleRgb(rgb, fade * 0.95));
          }
        }
      }
      return;
    }

    if (pattern === 'gradient') {
      // Serene slowly breathing gallery gradient
      const breathe = 0.5 + 0.5 * Math.sin(t * 0.9);
      const angle = t * 0.22;
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
          const nx = (x - 32) / 32;
          const ny = (y - 32) / 32;
          const proj = (nx * ca + ny * sa) * 0.5 + 0.5;
          const radial = 1 - Math.min(1, Math.hypot(nx, ny) * 0.85);
          const v = Math.min(1, Math.max(0, proj * 0.72 + radial * (0.2 + breathe * 0.22)));
          setPixel(this.currentBuf, x, y, samplePalette3(palette, v));
        }
      }
      return;
    }

    // mosaic: calm stained-glass pulsing pixel tiles
    const cell = Math.max(4, Math.round(8 / s));
    for (let y = 0; y < 64; y++) {
      const cy = Math.floor(y / cell);
      for (let x = 0; x < 64; x++) {
        const cx = Math.floor(x / cell);
        const edge = x % cell === 0 || y % cell === 0;
        const wave = Math.sin(cx * 0.9 + cy * 0.7 + t * 1.1) * 0.5 + 0.5;
        const rgb = samplePalette3(palette, wave);
        setPixel(this.currentBuf, x, y, scaleRgb(rgb, edge ? 0.35 : 0.92));
      }
    }
  }

  private renderMusic(ctx: RenderContext, palette: [RGB, RGB, RGB]) {
    const { audio, config, nowMs, albumPixels64, spotify } = ctx;
    const t = (nowMs / 1000) * config.speed;

    if (config.musicStyle === 'audio_waves') {
      // Layered horizon waves driven live by bass, mids, and beat pulse
      for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
          const bandIdx = Math.min(15, Math.floor((x / 64) * 16));
          const bandEnergy = audio.bands[bandIdx] ?? 0;
          const nx = (x / 64) * Math.PI * 2 * config.scale;
          const waveCenter =
            34 -
            bandEnergy * 18 -
            Math.sin(nx * 1.5 + t * 2.2) * (4 + audio.bass * 9) -
            Math.cos(nx * 3.0 - t * 1.6) * (2 + audio.mid * 5);

          const dist = Math.abs(y - waveCenter);
          const below = y > waveCenter;
          if (below) {
            const depth = Math.min(1, (y - waveCenter) / 30);
            const col = samplePalette3(palette, 0.85 - depth * 0.7 + audio.beatDecay * 0.15);
            setPixel(this.currentBuf, x, y, scaleRgb(col, 0.95 - depth * 0.45));
          } else {
            const glow = Math.exp(-dist * 0.22) * (0.65 + audio.beatDecay * 0.55);
            const bg = scaleRgb(palette[0], 0.25 + (1 - y / 64) * 0.25);
            const crest = scaleRgb(palette[2], glow);
            setPixel(this.currentBuf, x, y, [
              Math.min(255, bg[0] + crest[0]),
              Math.min(255, bg[1] + crest[1]),
              Math.min(255, bg[2] + crest[2]),
            ]);
          }
        }
      }
      return;
    }

    if (config.musicStyle === 'spectrum') {
      // 16-band LED analyzer bars with smooth floating peak caps
      for (let y = 0; y < 64; y++) {
        const bg = scaleRgb(palette[0], 0.18 + (y / 64) * 0.15);
        for (let x = 0; x < 64; x++) {
          setPixel(this.currentBuf, x, y, bg);
        }
      }
      for (let b = 0; b < 16; b++) {
        const val = audio.bands[b] ?? 0;
        const barHeight = Math.round(val * 54);
        if (barHeight >= this.peakHold[b]) {
          this.peakHold[b] = barHeight;
        } else {
          this.peakHold[b] = Math.max(0, this.peakHold[b] - 0.38);
        }
        const x0 = b * 4;
        for (let h = 0; h < barHeight; h++) {
          const y = 62 - h;
          const ratio = h / 54;
          const rgb = samplePalette3(palette, 0.15 + ratio * 0.85);
          // Horizontal LED segment lines every 2px for crisp retro look
          const segDim = h % 3 === 2 ? 0.65 : 1;
          for (let dx = 0; dx < 3; dx++) {
            setPixel(this.currentBuf, x0 + dx, y, scaleRgb(rgb, segDim));
          }
        }
        const peakY = Math.max(2, Math.round(62 - this.peakHold[b]));
        for (let dx = 0; dx < 3; dx++) {
          setPixel(this.currentBuf, x0 + dx, peakY, [255, 255, 255]);
        }
      }
      return;
    }

    if (config.musicStyle === 'radial') {
      // Concentric beat-pulsing ripple rings
      for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
          const dx = x - 31.5;
          const dy = y - 31.5;
          const dist = Math.hypot(dx, dy);
          const angle = Math.atan2(dy, dx);
          const bandIdx = Math.min(15, Math.floor(((angle + Math.PI) / (2 * Math.PI)) * 16));
          const bandVal = audio.bands[bandIdx] ?? 0;
          const ring =
            Math.sin(dist * 0.42 * config.scale - t * 3.8 - audio.bass * 4.5) * 0.5 + 0.5;
          const core = Math.exp(-Math.pow((dist - (8 + audio.bass * 14 + bandVal * 9)) / 6, 2));
          const v = Math.min(1, ring * 0.55 + core * 0.75 + audio.beatDecay * 0.25);
          const fade = Math.max(0.15, 1 - dist / 46);
          setPixel(this.currentBuf, x, y, scaleRgb(samplePalette3(palette, v), fade));
        }
      }
      return;
    }

    if (config.musicStyle === 'album_eq') {
      // Render real Spotify 64x64 album art if available, otherwise stylized vinyl/cover gradient
      if (albumPixels64 && albumPixels64.length >= 64 * 64 * 4) {
        for (let y = 0; y < 64; y++) {
          for (let x = 0; x < 64; x++) {
            const src = (y * 64 + x) * 4;
            const dim = y >= 48 ? 0.35 : 0.92;
            setPixel(this.currentBuf, x, y, [
              albumPixels64[src] * dim,
              albumPixels64[src + 1] * dim,
              albumPixels64[src + 2] * dim,
            ]);
          }
        }
      } else {
        // Stylized modern album-cover artwork based on extracted palette + spinning vinyl center
        for (let y = 0; y < 64; y++) {
          for (let x = 0; x < 64; x++) {
            const dx = x - 31.5;
            const dy = y - 24;
            const r = Math.hypot(dx, dy);
            const ang = Math.atan2(dy, dx) + t * 0.9;
            const bg = samplePalette3(palette, (x + y) / 128);
            if (r < 17) {
              const groove = 0.6 + 0.4 * Math.sin(r * 2.1 + Math.sin(ang * 2) * 0.5);
              const vinyl = r < 6 ? palette[2] : scaleRgb(palette[0], groove * 0.85);
              setPixel(this.currentBuf, x, y, vinyl);
            } else {
              const shimmer = 0.72 + 0.28 * Math.sin(ang * 2 + r * 0.15);
              setPixel(this.currentBuf, x, y, scaleRgb(bg, y >= 48 ? 0.3 : shimmer * 0.75));
            }
          }
        }
      }

      // Scrolling track title along y=49
      const label = spotify ? `${spotify.title} - ${spotify.artist}` : 'SPOTIFY READY';
      const totalWidth = label.length * 4;
      const offset = totalWidth > 60 ? -Math.floor((nowMs / 95) % (totalWidth + 24)) + 10 : Math.floor((64 - totalWidth) / 2);
      drawText3x5(this.currentBuf, label, offset, 48, [255, 255, 255], true);

      // Sleek 16-band mini EQ bars along bottom strip (y=55..63)
      for (let b = 0; b < 16; b++) {
        const h = Math.max(1, Math.round((audio.bands[b] ?? 0) * 8));
        const x0 = b * 4;
        const col = samplePalette3(palette, 0.35 + (b / 15) * 0.65);
        for (let dy = 0; dy < h; dy++) {
          for (let dx = 0; dx < 3; dx++) {
            setPixel(this.currentBuf, x0 + dx, 63 - dy, col);
          }
        }
      }
      return;
    }

    // beat_aurora: Aurora curtains supercharged by audio energy & beat flashes
    this.renderArt('aurora', nowMs, config.speed * (1 + audio.energy * 1.4), config.scale, palette);
    if (audio.beatDecay > 0.05) {
      const boost = 1 + audio.beatDecay * 0.45;
      for (let i = 0; i < this.currentBuf.length; i++) {
        this.currentBuf[i] = Math.min(255, this.currentBuf[i] * boost);
      }
    }
  }

  private renderClock(ctx: RenderContext, palette: [RGB, RGB, RGB], now: Date) {
    const { config, nowMs, outdoorTempF, outdoorLabel } = ctx;
    const rawHours = now.getHours();
    const hours = config.clock24h ? rawHours : rawHours % 12 || 12;
    const mins = now.getMinutes().toString().padStart(2, '0');
    const hrsStr = config.clock24h ? hours.toString().padStart(2, '0') : hours.toString();
    const colon = Math.floor(nowMs / 1000) % 2 === 0 ? ':' : ' ';
    const timeStr = `${hrsStr}${colon}${mins}`;
    const ampm = rawHours >= 12 ? 'PM' : 'AM';
    const dayStr = now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).toUpperCase();

    if (config.clockStyle === 'analog_glow') {
      // Ambient gradient backdrop + minimalist analog watch hands
      this.renderArt('gradient', nowMs, config.speed * 0.5, 1, palette);
      for (let i = 0; i < this.currentBuf.length; i++) {
        this.currentBuf[i] *= 0.35;
      }
      // Subtle dial markers
      for (let h = 0; h < 12; h++) {
        const a = (h / 12) * Math.PI * 2 - Math.PI / 2;
        const r = h % 3 === 0 ? 25 : 26;
        setPixel(this.currentBuf, 31.5 + Math.cos(a) * r, 31.5 + Math.sin(a) * r, palette[2]);
      }
      const drawHand = (angle: number, len: number, col: RGB) => {
        for (let r = 0; r <= len; r += 0.6) {
          setPixel(this.currentBuf, 31.5 + Math.cos(angle) * r, 31.5 + Math.sin(angle) * r, col);
        }
      };
      const sec = now.getSeconds() + now.getMilliseconds() / 1000;
      const minA = ((now.getMinutes() + sec / 60) / 60) * Math.PI * 2 - Math.PI / 2;
      const hrA = (((rawHours % 12) + now.getMinutes() / 60) / 12) * Math.PI * 2 - Math.PI / 2;
      const secA = (sec / 60) * Math.PI * 2 - Math.PI / 2;

      drawHand(hrA, 14, [255, 255, 255]);
      drawHand(minA, 21, palette[2]);
      drawHand(secA, 23, palette[1]);
      drawFilledCircle(this.currentBuf, 31.5, 31.5, 2, [255, 255, 255]);
      return;
    }

    // Layered calm backdrop for digital clock styles
    if (config.clockStyle === 'minimal_wave' || config.clockStyle === 'ambient_split') {
      this.renderArt('waves', nowMs, config.speed * 0.55, config.scale, palette);
      for (let i = 0; i < this.currentBuf.length; i++) {
        this.currentBuf[i] *= 0.45;
      }
    } else {
      // bold_center dark obsidian background
      for (let y = 0; y < 64; y++) {
        const bg = scaleRgb(palette[0], 0.18 + (y / 64) * 0.14);
        for (let x = 0; x < 64; x++) {
          setPixel(this.currentBuf, x, y, bg);
        }
      }
    }

    // Center time string (scale 2 if 4 chars like "9:42", scale 2 compact if 5 chars)
    const scale = timeStr.length <= 4 ? 2 : 2;
    const approxWidth = timeStr.length === 4 ? 40 : 52;
    const startX = Math.max(2, Math.floor((64 - approxWidth) / 2));
    const startY = config.clockStyle === 'ambient_split' ? 12 : 20;

    drawText5x7(this.currentBuf, timeStr, startX, startY, [255, 255, 255], scale, true);

    if (!config.clock24h) {
      drawText3x5(this.currentBuf, ampm, 54, startY + 9, palette[2], true);
    }

    // Date bar
    const shortDate = dayStr.replace(',', '').slice(0, 12);
    const dateX = Math.max(2, Math.floor((64 - shortDate.length * 4) / 2));
    drawText3x5(this.currentBuf, shortDate, dateX, startY + 20, palette[2], true);

    // Live outdoor weather & location readout (e.g. "38°F BROOKLYN")
    if (config.showIndoorTemp && outdoorTempF !== undefined) {
      const loc = (outdoorLabel || config.weather?.label || 'BROOKLYN')
        .trim()
        .toUpperCase()
        .slice(0, 10);
      const tempText = `${Math.round(outdoorTempF)}°F ${loc}`;
      const tx = Math.max(1, Math.floor((64 - (tempText.length * 4 - 1)) / 2));
      drawText3x5(this.currentBuf, tempText, tx, 54, [205, 215, 228], true);
    }
  }

  private renderMta(ctx: RenderContext, now: Date) {
    const { config, mtaArrivals, nowMs } = ctx;

    // Deep transit-sign obsidian background
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        setPixel(this.currentBuf, x, y, y < 10 ? [18, 20, 28] : [5, 6, 9]);
      }
    }

    // Header bar: Auto-scrolling station title cleanly masked before compact clock
    const headerLabel = (config.mta.stationName || 'NYC MTA').trim().toUpperCase();
    const hdrW = headerLabel.length * 4 - 1;
    let hdrX = 2;
    if (hdrW > 41) {
      const overflow = hdrW - 41 + 4;
      const scrollSec = overflow / 12;
      const cycle = 1.6 + scrollSec + 1.4;
      const phase = (nowMs / 1000) % cycle;
      if (phase > 1.6) {
        const offset = Math.floor(Math.min(scrollSec, phase - 1.6) * 12);
        hdrX = 2 - offset;
      }
    }
    drawText3x5(this.currentBuf, headerLabel, hdrX, 2, [251, 191, 36]);

    // Mask header right side (x=43..63) before drawing compact clock so scrolling title never overlaps
    for (let y = 0; y < 9; y++) {
      for (let x = 43; x < 64; x++) {
        setPixel(this.currentBuf, x, y, [18, 20, 28]);
      }
    }
    const rawH = now.getHours();
    const hh = config.clock24h
      ? rawH.toString().padStart(2, '0')
      : (rawH % 12 || 12).toString();
    const mm = now.getMinutes().toString().padStart(2, '0');
    const clkStr = `${hh}:${mm}`;
    drawText3x5(this.currentBuf, clkStr, 63 - clkStr.length * 4, 2, [180, 190, 205]);

    // Amber divider line
    for (let x = 0; x < 64; x++) {
      setPixel(this.currentBuf, x, 9, [251, 191, 36], 0.45);
    }

    // Up to 4 live subway arrival rows (each 13px tall)
    const rows = mtaArrivals.slice(0, Math.min(4, config.mta.maxRows));
    if (rows.length === 0) {
      drawText3x5(this.currentBuf, 'LOADING MTA', 10, 28, [251, 191, 36]);
      drawText3x5(this.currentBuf, 'GTFS-RT...', 14, 36, [148, 163, 184]);
      return;
    }

    rows.forEach((arr, idx) => {
      const yBase = 11 + idx * 13;
      const rawBullet = hexToRgb(arr.color);
      const textRgb = hexToRgb(arr.textColor);
      const isDarkGlyph = textRgb[0] < 40 && textRgb[1] < 40 && textRgb[2] < 40;
      const bulletRgb = scaleRgb(rawBullet, isDarkGlyph ? 0.78 : 0.92);

      // Bigger 11x11 circular MTA route bullet + crisp 5x7 route letter
      drawFilledCircle(this.currentBuf, 6, yBase + 5, 5.1, bulletRgb);
      drawText5x7(this.currentBuf, arr.routeId.slice(0, 1), 4, yBase + 2, textRgb, 1, false);

      // Short borough-aware direction label (MAN / BKLYN / UPTOWN / DOWNTN)
      const dest = arr.destination.toUpperCase().slice(0, 7);
      drawText3x5(this.currentBuf, dest, 15, yBase + 3, [238, 242, 246]);

      // Arrival minutes right-aligned (amber/emerald highlight when arriving)
      const eta = arr.isArriving || arr.minutesAway <= 0 ? 'NOW' : `${arr.minutesAway}M`;
      const etaX = 63 - eta.length * 4;
      const etaColor: RGB = arr.minutesAway <= 2 ? [52, 211, 153] : [251, 191, 36];
      drawText3x5(this.currentBuf, eta, etaX, yBase + 3, etaColor);

      // Subtle row separator
      if (idx < rows.length - 1) {
        for (let x = 2; x < 62; x++) {
          setPixel(this.currentBuf, x, yBase + 12, [35, 40, 52]);
        }
      }
    });
  }

  private renderText(ctx: RenderContext, palette: [RGB, RGB, RGB]) {
    const { config, nowMs } = ctx;
    const tc = config.text;
    const rawMsg = (tc.message || 'LIGHTBOX').trim() || 'LIGHTBOX';

    // 1) Render subtle backdrop
    if (tc.backdrop === 'obsidian') {
      for (let y = 0; y < 64; y++) {
        for (let x = 0; x < 64; x++) {
          setPixel(this.currentBuf, x, y, [4, 5, 8]);
        }
      }
    } else {
      this.renderArt(tc.backdrop, nowMs, config.speed * 0.55, config.scale, palette);
      for (let i = 0; i < this.currentBuf.length; i++) {
        this.currentBuf[i] *= 0.34;
      }
    }

    // 2) Dynamic per-pixel text color resolver
    const solidRgb = hexToRgb(tc.color || '#fbbf24');
    const tSec = nowMs / 1000;
    const colorAt = (px: number, py: number): RGB => {
      if (tc.colorMode === 'solid') return solidRgb;
      if (tc.colorMode === 'palette') {
        const wave = ((px / 64 + py / 128 + tSec * 0.18) % 1 + 1) % 1;
        // Favor the brighter mid-to-highlight stops so letters stay super legible
        return samplePalette3(palette, 0.35 + wave * 0.65);
      }
      // Smooth rainbow hue sweep
      const hue = (((px * 4.5 + tSec * 90) % 360) + 360) % 360;
      const c = 1;
      const x = 1 - Math.abs(((hue / 60) % 2) - 1);
      let r = 0, g = 0, b = 0;
      if (hue < 60) [r, g, b] = [c, x, 0];
      else if (hue < 120) [r, g, b] = [x, c, 0];
      else if (hue < 180) [r, g, b] = [0, c, x];
      else if (hue < 240) [r, g, b] = [0, x, c];
      else if (hue < 300) [r, g, b] = [x, 0, c];
      else [r, g, b] = [c, 0, x];
      return [r * 255, g * 255, b * 255];
    };

    const { glyphH, lineAdvance } = getStyledFontMetrics(tc.font, tc.size);

    // 3) Scrolling marquee mode
    if (tc.scrolling) {
      const textWidth = measureStyledTextWidth(rawMsg, tc.font, tc.size);
      const travel = textWidth + 72; // Enter cleanly from right edge and exit left edge
      const pxPerSec = Math.max(8, Math.min(90, tc.scrollSpeed));
      const offset = ((nowMs / 1000) * pxPerSec) % travel;
      const x = 66 - offset;
      const y = Math.floor((64 - glyphH) / 2);
      drawStyledText(this.currentBuf, rawMsg, x, y, tc.font, tc.size, colorAt);
      return;
    }

    // 4) Static centered multi-line word-wrapped mode
    const maxLineWidth = 60;
    const words = rawMsg.split(/\s+/);
    const lines: string[] = [];
    let current = '';

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measureStyledTextWidth(candidate, tc.font, tc.size) <= maxLineWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        // If a single word is wider than 60px, slice it cleanly into chunks
        if (measureStyledTextWidth(word, tc.font, tc.size) > maxLineWidth) {
          let chunk = '';
          for (const ch of word) {
            if (measureStyledTextWidth(chunk + ch, tc.font, tc.size) <= maxLineWidth) {
              chunk += ch;
            } else {
              if (chunk) lines.push(chunk);
              chunk = ch;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);

    const maxVisibleLines = Math.max(1, Math.floor(60 / lineAdvance));
    const visible = lines.slice(0, maxVisibleLines);
    const totalHeight = visible.length * lineAdvance - (lineAdvance - glyphH);
    const startY = Math.max(2, Math.floor((64 - totalHeight) / 2));

    visible.forEach((line, idx) => {
      const w = measureStyledTextWidth(line, tc.font, tc.size);
      const x = Math.max(1, Math.floor((64 - w) / 2));
      const y = startY + idx * lineAdvance;
      drawStyledText(this.currentBuf, line, x, y, tc.font, tc.size, colorAt);
    });
  }
}
