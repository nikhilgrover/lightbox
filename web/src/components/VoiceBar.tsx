import React, { useState } from 'react';
import { Mic, Send, Sparkles } from 'lucide-react';
import { LightboxConfig } from '../types/lightbox';
import { parseVoiceCommand } from '../services/voiceCommandParser';

interface VoiceBarProps {
  config: LightboxConfig;
  onApplyPatch: (patch: Partial<LightboxConfig>) => void;
}

const EXAMPLE_COMMANDS = [
  'Ocean waves',
  'Scroll Welcome Home',
  'Show subway',
  'Album cover',
  'Warm sunset waves at 40%',
  'Analog clock',
];

export const VoiceBar: React.FC<VoiceBarProps> = ({ config, onApplyPatch }) => {
  const [text, setText] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [listening, setListening] = useState(false);

  const runCommand = (utterance: string) => {
    const res = parseVoiceCommand(utterance, config);
    setFeedback(res.summary);
    if (res.matched) {
      onApplyPatch(res.patch);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    runCommand(text);
    setText('');
  };

  const handleSpeech = () => {
    const SpeechRec =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;

    if (!SpeechRec) {
      setFeedback('Browser speech recognition unavailable — type or tap an example command below.');
      return;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const recognition = new (SpeechRec as any)();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    setListening(true);
    setFeedback('Listening... say e.g. "Ocean waves" or "Show subway"');

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recognition.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      setListening(false);
      if (transcript) {
        setText(transcript);
        runCommand(transcript);
      }
    };
    recognition.onerror = () => {
      setListening(false);
      setFeedback('Could not capture speech — try typing a voice command.');
    };
    recognition.onend = () => setListening(false);
    recognition.start();
  };

  return (
    <div className="p-3.5 rounded-2xl bg-zinc-900/75 border border-zinc-800 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-[11px] font-bold text-amber-300 uppercase tracking-wider">
          <Sparkles className="w-3.5 h-3.5" />
          Voice Control Preview (ESP-SR / AI Voice)
        </span>
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleSpeech}
          className={`p-2.5 rounded-xl border transition-all shrink-0 ${
            listening
              ? 'bg-rose-500/20 border-rose-400 text-rose-300 animate-pulse'
              : 'bg-zinc-950 border-zinc-800 text-amber-400 hover:border-amber-400/50'
          }`}
          title="Speak a voice command"
        >
          <Mic className="w-4 h-4" />
        </button>

        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder='Say or type: "warm sunset waves at 40%"...'
          className="flex-1 px-3 py-2 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-amber-400"
        />

        <button
          type="submit"
          className="p-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 shrink-0"
          title="Run voice command"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>

      <div className="flex flex-wrap gap-1.5">
        {EXAMPLE_COMMANDS.map((cmd) => (
          <button
            key={cmd}
            type="button"
            onClick={() => runCommand(cmd)}
            className="px-2 py-1 rounded-lg bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-[10px] text-zinc-400 hover:text-zinc-200 transition-colors"
          >
            &ldquo;{cmd}&rdquo;
          </button>
        ))}
      </div>

      {feedback && (
        <p className="text-[11px] text-amber-300/90 font-medium">{feedback}</p>
      )}
    </div>
  );
};
