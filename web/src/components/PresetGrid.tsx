import React, { useState } from 'react';
import { LightboxConfig, LightboxPreset } from '../types/lightbox';
import { Plus, Trash2, Check } from 'lucide-react';

interface PresetGridProps {
  presets: LightboxPreset[];
  activePresetId: string | null;
  currentConfig: LightboxConfig;
  onSelectPreset: (preset: LightboxPreset) => void;
  onSaveCustomPreset: (name: string, emoji: string) => void;
  onDeleteCustomPreset: (id: string) => void;
}

const EMOJI_CHOICES = ['🎨', '🌅', '🌊', '✨', '🎵', '🌙', '🔥', '💜', '🚇', '🌿'];

export const PresetGrid: React.FC<PresetGridProps> = ({
  presets,
  activePresetId,
  currentConfig,
  onSelectPreset,
  onSaveCustomPreset,
  onDeleteCustomPreset,
}) => {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmoji, setNewEmoji] = useState('🎨');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    onSaveCustomPreset(newName.trim(), newEmoji);
    setNewName('');
    setCreating(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-bold text-white">Curated &amp; Saved Presets</h2>
          <p className="text-xs text-zinc-400">One-tap moods for any time of day</p>
        </div>

        <button
          onClick={() => setCreating((v) => !v)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-400/10 border border-amber-400/30 text-amber-300 hover:bg-amber-400/20 text-xs font-semibold transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Save Current</span>
        </button>
      </div>

      {creating && (
        <form
          onSubmit={handleSave}
          className="p-3.5 rounded-2xl bg-zinc-900 border border-amber-400/30 space-y-3"
        >
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Preset name (e.g. Sunday Chill)..."
              className="flex-1 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400"
              autoFocus
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-xl bg-amber-400 text-zinc-950 font-bold text-xs hover:bg-amber-300"
            >
              Save
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {EMOJI_CHOICES.map((em) => (
              <button
                type="button"
                key={em}
                onClick={() => setNewEmoji(em)}
                className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm border transition-colors ${
                  newEmoji === em
                    ? 'bg-amber-400/20 border-amber-400'
                    : 'bg-zinc-950 border-zinc-800 hover:border-zinc-700'
                }`}
              >
                {em}
              </button>
            ))}
          </div>
        </form>
      )}

      <div className="grid grid-cols-2 gap-2.5">
        {presets.map((preset) => {
          const isActive = activePresetId === preset.id && currentConfig.power;
          const colors = preset.patch.palette || currentConfig.palette;

          return (
            <div
              key={preset.id}
              onClick={() => onSelectPreset(preset)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && onSelectPreset(preset)}
              className={`relative p-3.5 rounded-2xl border text-left transition-all cursor-pointer group ${
                isActive
                  ? 'bg-zinc-900 border-amber-400/70 ring-1 ring-amber-400/30 shadow-lg'
                  : 'bg-zinc-900/60 border-zinc-800/80 hover:border-zinc-700 hover:bg-zinc-900'
              }`}
            >
              {/* Color strip preview */}
              <div
                className="h-1.5 w-full rounded-full mb-2.5 opacity-90"
                style={{
                  background: `linear-gradient(90deg, ${colors[0]}, ${colors[1]}, ${colors[2]})`,
                }}
              />

              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-base leading-none">{preset.emoji}</span>
                    <span className="text-xs font-bold text-white truncate">
                      {preset.name}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-1 truncate">
                    {preset.subtitle}
                  </p>
                </div>

                {isActive && (
                  <span className="w-5 h-5 rounded-full bg-amber-400 text-zinc-950 flex items-center justify-center shrink-0">
                    <Check className="w-3 h-3 stroke-[3]" />
                  </span>
                )}

                {!preset.builtIn && !isActive && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteCustomPreset(preset.id);
                    }}
                    className="p-1 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-zinc-800"
                    title="Delete custom preset"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
