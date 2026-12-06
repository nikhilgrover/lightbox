import { LightboxConfig } from '../types/lightbox';
import { BUILT_IN_PRESETS, CURATED_PALETTES, DEFAULT_CONFIG } from '../data/presets';

export interface VoiceParseResult {
  matched: boolean;
  summary: string;
  patch: Partial<LightboxConfig>;
}

/**
 * Deterministic voice command parser that mirrors the ESP32-S3 offline ESP-SR command set
 * AND handles rich natural-language phrases (e.g. "cozy warm sunset waves at 30 percent"
 * or "scroll Happy Birthday").
 */
export function parseVoiceCommand(
  rawText: string,
  currentConfig?: LightboxConfig
): VoiceParseResult {
  const text = rawText.toLowerCase().trim();
  if (!text) {
    return { matched: false, summary: 'No command heard.', patch: {} };
  }

  // Custom static / scrolling text message commands:
  // e.g. "say Happy Birthday", "scroll Dinner is ready", "display Welcome Home"
  const msgMatch = rawText
    .trim()
    .match(/^(?:say|display|show text|write|scroll|banner)\s+["']?(.+?)["']?$/i);
  if (msgMatch && msgMatch[1]) {
    const verb = rawText.trim().split(/\s+/)[0].toLowerCase();
    const message = msgMatch[1].trim().slice(0, 64);
    const baseText = currentConfig?.text ?? DEFAULT_CONFIG.text;
    const scrolling = verb === 'scroll' ? true : verb === 'display' ? false : baseText.scrolling;
    return {
      matched: true,
      summary: `${scrolling ? 'Scrolling' : 'Static'} sign: "${message}"`,
      patch: {
        power: true,
        mode: 'text',
        activePresetId: null,
        text: {
          ...baseText,
          message,
          scrolling,
        },
      },
    };
  }

  const patch: Partial<LightboxConfig> = {};
  const notes: string[] = [];

  // Power controls
  if (/\b(turn off|power off|sleep|lights out)\b/.test(text)) {
    return {
      matched: true,
      summary: 'Turned Lightbox off',
      patch: { power: false },
    };
  }
  if (/\b(turn on|wake up|power on)\b/.test(text)) {
    patch.power = true;
    notes.push('Power on');
  }

  // Direct preset matching
  for (const preset of BUILT_IN_PRESETS) {
    if (text.includes(preset.name.toLowerCase())) {
      return {
        matched: true,
        summary: `Activated "${preset.name}" preset`,
        patch: { ...preset.patch, activePresetId: preset.id, power: true },
      };
    }
  }

  // Mode detection
  if (/\b(subway|train|trains|mta|commute|barclays|atlantic)\b/.test(text)) {
    patch.mode = 'mta';
    patch.power = true;
    notes.push('MTA Subway mode');
  } else if (/\b(clock|time|analog|watch)\b/.test(text)) {
    patch.mode = 'clock';
    patch.power = true;
    if (text.includes('analog')) patch.clockStyle = 'analog_glow';
    else if (text.includes('bold') || text.includes('minimal')) patch.clockStyle = 'bold_center';
    else patch.clockStyle = 'minimal_wave';
    notes.push('Clock mode');
  } else if (/\b(music|spotify|echo|visualizer|spectrum|album|dance|party|beat)\b/.test(text)) {
    patch.mode = 'music';
    patch.power = true;
    if (text.includes('album') || text.includes('cover')) patch.musicStyle = 'album_eq';
    else if (text.includes('spectrum') || text.includes('bars') || text.includes('club')) patch.musicStyle = 'spectrum';
    else if (text.includes('radial') || text.includes('pulse') || text.includes('ring')) patch.musicStyle = 'radial';
    else if (text.includes('aurora')) patch.musicStyle = 'beat_aurora';
    else patch.musicStyle = 'audio_waves';
    notes.push('Music Sync mode');
  } else if (/\b(smart|auto)\b/.test(text)) {
    patch.mode = 'smart_auto';
    patch.power = true;
    notes.push('Smart Auto mode');
  }

  // Art patterns
  if (/\b(wave|waves|ocean|water|sea)\b/.test(text)) {
    if (!patch.mode) patch.mode = 'art';
    patch.artPattern = 'waves';
    patch.power = true;
    notes.push('Waves pattern');
  } else if (/\b(aurora|northern lights|borealis)\b/.test(text)) {
    if (!patch.mode) patch.mode = 'art';
    patch.artPattern = 'aurora';
    patch.power = true;
    notes.push('Aurora pattern');
  } else if (/\b(fire|fireplace|cozy|hearth|ember)\b/.test(text)) {
    if (!patch.mode) patch.mode = 'art';
    patch.artPattern = 'fireplace';
    patch.power = true;
    notes.push('Fireplace pattern');
  } else if (/\b(lava|bubble|bubbles|lamp)\b/.test(text)) {
    if (!patch.mode) patch.mode = 'art';
    patch.artPattern = 'lava';
    patch.power = true;
    notes.push('Lava Lamp pattern');
  } else if (/\b(plasma|psychedelic|trippy)\b/.test(text)) {
    if (!patch.mode) patch.mode = 'art';
    patch.artPattern = 'plasma';
    patch.power = true;
    notes.push('Plasma pattern');
  } else if (/\b(rain|matrix|storm)\b/.test(text)) {
    if (!patch.mode) patch.mode = 'art';
    patch.artPattern = 'rain';
    patch.power = true;
    notes.push('Pixel Rain pattern');
  } else if (/\b(mosaic|tile|stained glass)\b/.test(text)) {
    if (!patch.mode) patch.mode = 'art';
    patch.artPattern = 'mosaic';
    patch.power = true;
    notes.push('Mosaic pattern');
  } else if (/\b(calm|breathe|breathing|gradient|ambient)\b/.test(text)) {
    if (!patch.mode) patch.mode = 'art';
    patch.artPattern = 'gradient';
    patch.power = true;
    notes.push('Breathing Gradient');
  }

  // Color / Mood palettes
  const colorHints: [RegExp, string][] = [
    [/\b(sunset|orange|warm|golden|amber)\b/, 'sunset'],
    [/\b(ocean|blue|aqua|cyan|sea)\b/, 'ocean'],
    [/\b(aurora|green|emerald|nordic)\b/, 'aurora'],
    [/\b(pink|vapor|lofi|lo-fi|magenta)\b/, 'lofi'],
    [/\b(fire|red|ember|crimson)\b/, 'ember'],
    [/\b(forest|moss|jade|nature)\b/, 'forest'],
    [/\b(purple|lavender|violet)\b/, 'lavender'],
    [/\b(coral|peach|rose)\b/, 'coral'],
    [/\b(cyber|neon|tokyo)\b/, 'cyber'],
  ];
  for (const [regex, palId] of colorHints) {
    if (regex.test(text)) {
      const found = CURATED_PALETTES.find((p) => p.id === palId);
      if (found) {
        patch.palette = found.colors;
        notes.push(`${found.name} palette`);
        break;
      }
    }
  }

  // Brightness
  const pctMatch = text.match(/(\d{1,3})\s*(%|percent)/);
  if (pctMatch) {
    const val = Math.max(5, Math.min(100, parseInt(pctMatch[1], 10)));
    patch.brightness = val;
    notes.push(`Brightness ${val}%`);
  } else if (/\b(dim|night|soft|low)\b/.test(text)) {
    patch.brightness = 22;
    notes.push('Dimmed to 22%');
  } else if (/\b(bright|brighter|max|full)\b/.test(text)) {
    patch.brightness = 90;
    notes.push('Brightness 90%');
  }

  // Speed
  if (/\b(slow|slower|chill|relax)\b/.test(text)) {
    patch.speed = 0.5;
    notes.push('Slow speed');
  } else if (/\b(fast|faster|energetic|hype)\b/.test(text)) {
    patch.speed = 1.9;
    notes.push('Fast speed');
  }

  if (notes.length === 0) {
    return {
      matched: false,
      summary: `Didn't recognize "${rawText}". Try "ocean waves", "show subway", "music mode", or "warm sunset at 40%".`,
      patch: {},
    };
  }

  patch.activePresetId = null;
  return {
    matched: true,
    summary: notes.join(' • '),
    patch,
  };
}
