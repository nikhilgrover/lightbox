/**
 * Voice intent interpreter for both deterministic fast commands and optional
 * Gemini Flash natural-language mood requests (e.g. "cozy rainy jazz evening").
 */
export interface VoiceConfigPatch {
  power?: boolean;
  mode?: 'smart_auto' | 'art' | 'music' | 'clock' | 'mta' | 'text';
  artPattern?: string;
  musicStyle?: string;
  palette?: [string, string, string];
  brightness?: number;
  speed?: number;
  text?: {
    message: string;
    scrolling: boolean;
  };
}

export async function interpretVoiceTranscript(
  transcript: string
): Promise<{ summary: string; patch: VoiceConfigPatch }> {
  const lower = transcript.toLowerCase().trim();

  // Custom static/scrolling message voice triggers: "say ...", "scroll ...", "display ..."
  const msgMatch = transcript
    .trim()
    .match(/^(?:say|display|show text|write|scroll|banner)\s+["']?(.+?)["']?$/i);
  if (msgMatch && msgMatch[1]) {
    const verb = transcript.trim().split(/\s+/)[0].toLowerCase();
    const message = msgMatch[1].trim().slice(0, 64);
    const scrolling = verb === 'scroll';
    return {
      summary: `${scrolling ? 'Scrolling' : 'Static'} message: "${message}"`,
      patch: {
        power: true,
        mode: 'text',
        text: { message, scrolling },
      },
    };
  }

  // Fast deterministic path (0ms, zero API cost)
  if (lower.includes('turn off') || lower.includes('sleep')) {
    return { summary: 'Power off', patch: { power: false } };
  }
  if (lower.includes('subway') || lower.includes('train') || lower.includes('mta')) {
    return { summary: 'Switched to NYC Subway', patch: { power: true, mode: 'mta' } };
  }
  if (lower.includes('clock') || lower.includes('time')) {
    return { summary: 'Switched to Clock', patch: { power: true, mode: 'clock' } };
  }
  if (lower.includes('music') || lower.includes('spotify') || lower.includes('album')) {
    return {
      summary: 'Switched to Music Sync',
      patch: {
        power: true,
        mode: 'music',
        musicStyle: lower.includes('album') ? 'album_eq' : 'audio_waves',
      },
    };
  }
  if (lower.includes('fire')) {
    return {
      summary: 'Cozy Fireplace',
      patch: {
        power: true,
        mode: 'art',
        artPattern: 'fireplace',
        palette: ['#290902', '#dc2626', '#fbbf24'],
      },
    };
  }
  if (lower.includes('aurora') || lower.includes('northern')) {
    return {
      summary: 'Northern Lights',
      patch: {
        power: true,
        mode: 'art',
        artPattern: 'aurora',
        palette: ['#0f172a', '#10b981', '#a855f7'],
      },
    };
  }

  // Optional Gemini Flash fallback for open-ended mood prompts when GEMINI_API_KEY is configured
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    try {
      const prompt = `Convert this smart LED art frame voice request into compact JSON with optional keys: power (boolean), mode ("art"|"music"|"clock"|"mta"|"smart_auto"), artPattern ("waves"|"aurora"|"plasma"|"lava"|"fireplace"|"rain"|"gradient"|"mosaic"), palette (3 hex strings from dark to bright), brightness (10-100), speed (0.2-2.0). Request: "${transcript}". Return JSON only.`;
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${geminiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: 'application/json' },
          }),
        }
      );
      if (res.ok) {
        const json = (await res.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const raw = json.candidates?.[0]?.content?.parts?.[0]?.text;
        if (raw) {
          const patch = JSON.parse(raw) as VoiceConfigPatch;
          return { summary: `AI mood: "${transcript}"`, patch: { power: true, ...patch } };
        }
      }
    } catch {
      // Fall through to default calm waves
    }
  }

  return {
    summary: 'Ocean Waves',
    patch: {
      power: true,
      mode: 'art',
      artPattern: 'waves',
      palette: ['#03256c', '#06b6d4', '#a5f3fc'],
    },
  };
}
