import React from 'react';
import {
  LightboxConfig,
  TextBackdrop,
  TextColorMode,
  TextConfig,
  TextFontStyle,
} from '../types/lightbox';
import { AlignCenter, Gauge, Layers, Palette, Sparkles, Type } from 'lucide-react';

interface TextPanelProps {
  config: LightboxConfig;
  onUpdateConfig: (patch: Partial<LightboxConfig>) => void;
}

const QUICK_MESSAGES = [
  'WELCOME HOME',
  'HAPPY BIRTHDAY!',
  'DINNER IS READY',
  'GOOD MORNING ♥',
  'ON A CALL',
  'DO NOT DISTURB',
];

const FONT_STYLES: { id: TextFontStyle; label: string; sample: string }[] = [
  { id: 'pixel_5x7', label: 'Classic 5×7', sample: 'Crisp LED sign' },
  { id: 'bold_block', label: 'Bold Block', sample: 'Chunky display' },
  { id: 'compact_3x5', label: 'Compact 3×5', sample: 'Multi-line notes' },
  { id: 'retro_serif', label: 'Retro Serif', sample: 'Stylized caps' },
];

const SIZES: { id: 1 | 2 | 3; label: string; hint: string }[] = [
  { id: 1, label: 'Small', hint: '1× (multi-line)' },
  { id: 2, label: 'Medium', hint: '2× (balanced)' },
  { id: 3, label: 'Large', hint: '3× (marquee)' },
];

const COLOR_SWATCHES = [
  '#ffffff',
  '#fbbf24',
  '#f97316',
  '#fb7185',
  '#ec4899',
  '#a855f7',
  '#38bdf8',
  '#34d399',
];

const BACKDROPS: { id: TextBackdrop; label: string }[] = [
  { id: 'obsidian', label: 'Solid Dark' },
  { id: 'waves', label: 'Calm Waves' },
  { id: 'aurora', label: 'Aurora' },
  { id: 'gradient', label: 'Soft Glow' },
];

export const TextPanel: React.FC<TextPanelProps> = ({ config, onUpdateConfig }) => {
  const tc = config.text;

  const updateText = (patch: Partial<TextConfig>) => {
    onUpdateConfig({
      power: true,
      mode: 'text',
      activePresetId: null,
      text: { ...tc, ...patch },
    });
  };

  return (
    <div className="space-y-4">
      {/* Message Input Card */}
      <div className="p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
            <Type className="w-3.5 h-3.5 text-amber-400" />
            <span>Display Message</span>
          </div>
          <span className="text-[10px] font-mono text-zinc-500">
            {tc.message.length}/64 chars
          </span>
        </div>

        <input
          type="text"
          maxLength={64}
          value={tc.message}
          onChange={(e) => updateText({ message: e.target.value })}
          placeholder="Type a note for Lightbox (e.g. WELCOME HOME)..."
          className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm font-semibold text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400"
        />

        <div className="flex flex-wrap gap-1.5">
          {QUICK_MESSAGES.map((msg) => (
            <button
              key={msg}
              type="button"
              onClick={() => updateText({ message: msg })}
              className="px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 hover:border-amber-400/50 text-[11px] text-zinc-300 hover:text-amber-300 transition-colors"
            >
              {msg}
            </button>
          ))}
        </div>
      </div>

      {/* Motion: Static vs Scrolling Marquee */}
      <div className="p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
        <div className="flex items-center gap-1.5 text-xs font-bold text-white">
          <AlignCenter className="w-3.5 h-3.5 text-amber-400" />
          <span>Layout &amp; Motion</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => updateText({ scrolling: false })}
            className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-all ${
              !tc.scrolling
                ? 'bg-amber-400 text-zinc-950 border-amber-400 shadow'
                : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700'
            }`}
          >
            Static Centered
          </button>
          <button
            type="button"
            onClick={() => updateText({ scrolling: true })}
            className={`py-2.5 px-3 rounded-xl text-xs font-bold border transition-all ${
              tc.scrolling
                ? 'bg-amber-400 text-zinc-950 border-amber-400 shadow'
                : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700'
            }`}
          >
            Scrolling Marquee
          </button>
        </div>

        {tc.scrolling && (
          <div className="space-y-1 pt-1">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-zinc-300">
                <Gauge className="w-3.5 h-3.5 text-amber-400" />
                Scroll Speed
              </span>
              <span className="font-mono text-zinc-400">{tc.scrollSpeed} px/s</span>
            </div>
            <input
              type="range"
              min={12}
              max={75}
              step={1}
              value={tc.scrollSpeed}
              onChange={(e) => updateText({ scrollSpeed: parseInt(e.target.value, 10) })}
              className="w-full lightbox-slider"
            />
          </div>
        )}
      </div>

      {/* Font Style & Size */}
      <div className="p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3">
        <div className="flex items-center gap-1.5 text-xs font-bold text-white">
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          <span>Font &amp; Size</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {FONT_STYLES.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => updateText({ font: f.id })}
              className={`p-2.5 rounded-xl border text-left transition-colors ${
                tc.font === f.id
                  ? 'bg-amber-400/15 border-amber-400/60 text-white'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              <p className="text-xs font-bold">{f.label}</p>
              <p className="text-[10px] text-zinc-400 mt-0.5">{f.sample}</p>
            </button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-2 pt-1">
          {SIZES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => updateText({ size: s.id })}
              className={`py-2 px-2 rounded-xl border text-center transition-colors ${
                tc.size === s.id
                  ? 'bg-amber-400/15 border-amber-400/60 text-amber-300'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              <p className="text-xs font-bold">{s.label}</p>
              <p className="text-[10px] text-zinc-500">{s.hint}</p>
            </button>
          ))}
        </div>
      </div>

      {/* Text Color & Backdrop */}
      <div className="p-4 rounded-2xl bg-zinc-900/80 border border-zinc-800 space-y-3.5">
        <div className="flex items-center gap-1.5 text-xs font-bold text-white">
          <Palette className="w-3.5 h-3.5 text-amber-400" />
          <span>Text Color</span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: 'solid', label: 'Solid Color' },
              { id: 'palette', label: 'Theme Gradient' },
              { id: 'rainbow', label: 'Rainbow' },
            ] as { id: TextColorMode; label: string }[]
          ).map((cm) => (
            <button
              key={cm.id}
              type="button"
              onClick={() => updateText({ colorMode: cm.id })}
              className={`py-2 px-2 rounded-xl text-[11px] font-bold border transition-colors ${
                tc.colorMode === cm.id
                  ? 'bg-amber-400/15 border-amber-400/60 text-amber-300'
                  : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
              }`}
            >
              {cm.label}
            </button>
          ))}
        </div>

        {tc.colorMode === 'solid' && (
          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              {COLOR_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => updateText({ color: hex })}
                  className={`w-7 h-7 rounded-lg border-2 transition-transform ${
                    tc.color.toLowerCase() === hex
                      ? 'border-white scale-110'
                      : 'border-zinc-800 hover:scale-105'
                  }`}
                  style={{ backgroundColor: hex }}
                  title={hex}
                />
              ))}
            </div>
            <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer shrink-0">
              <span>Custom</span>
              <input
                type="color"
                value={tc.color}
                onChange={(e) => updateText({ color: e.target.value })}
                className="w-7 h-7 rounded-lg bg-transparent border border-zinc-700 cursor-pointer"
              />
            </label>
          </div>
        )}

        <div className="pt-2 border-t border-zinc-800/80 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
            <Layers className="w-3.5 h-3.5 text-amber-400" />
            <span>Background Layer</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {BACKDROPS.map((bg) => (
              <button
                key={bg.id}
                type="button"
                onClick={() => updateText({ backdrop: bg.id })}
                className={`py-2 px-2 rounded-xl text-[11px] font-semibold border transition-colors ${
                  tc.backdrop === bg.id
                    ? 'bg-amber-400/15 border-amber-400/60 text-amber-300'
                    : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                }`}
              >
                {bg.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
