import React from 'react';
import {
  ArrowRight,
  Clock,
  Hand,
  Heart,
  Moon,
  Music2,
  Power,
  Send,
  Sliders,
  Sparkles,
  TrainFront,
  Type,
  Wifi,
} from 'lucide-react';

export type ControlTabTarget = 'presets' | 'music' | 'text' | 'customize';

interface HomePageProps {
  onOpenControls: (tab?: ControlTabTarget) => void;
}

const LETTER_CONTENT = typeof __HEADLINE_LETTER__ === 'string' ? __HEADLINE_LETTER__ : '';

export const HomePage: React.FC<HomePageProps> = ({ onOpenControls }) => {
  const letterParagraphs = LETTER_CONTENT.split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  return (
    <div className="max-w-3xl mx-auto px-4 pt-8 pb-16 space-y-12">
      {/* Holiday Headline & Personal Letter */}
      <section className="relative">
        {/* Subtle warm ambient glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-10 left-1/2 -translate-x-1/2 w-[360px] sm:w-[520px] h-44 rounded-full bg-amber-400/12 blur-3xl"
        />

        <div className="relative text-center space-y-3 mb-7">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/10 border border-amber-400/25 text-amber-300 text-[11px] font-semibold tracking-wide">
            <Heart className="w-3.5 h-3.5 fill-amber-400/30 text-amber-300" />
            <span>Made for You</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-white">
            Happy Holidays to my wife
          </h1>
        </div>

        {/* Personal Letter Card */}
        {letterParagraphs.length > 0 && (
          <article className="relative rounded-3xl bg-gradient-to-b from-zinc-900/90 to-zinc-950/95 border border-amber-400/20 shadow-[0_20px_60px_rgba(0,0,0,0.55)] p-6 sm:p-9 space-y-5">
            <div
              aria-hidden="true"
              className="absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-amber-400/45 to-transparent"
            />
            {letterParagraphs.map((para, idx) => (
              <p
                key={idx}
                className={`whitespace-pre-line leading-relaxed ${
                  idx === 0
                    ? 'text-base sm:text-lg font-semibold text-amber-200'
                    : idx === letterParagraphs.length - 1
                    ? 'text-sm sm:text-base font-medium text-amber-100/95 pt-1'
                    : 'text-sm sm:text-[15px] text-zinc-200/95 leading-7'
                }`}
              >
                {para}
              </p>
            ))}
          </article>
        )}

        {/* Quick Jump to Controls */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onOpenControls('presets')}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-extrabold text-sm shadow-[0_0_24px_rgba(251,191,36,0.28)] transition-all"
          >
            <Sparkles className="w-4 h-4" />
            <span>Open Lightbox Controls</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onOpenControls('music')}
            className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 font-bold text-sm transition-colors"
          >
            <Music2 className="w-4 h-4 text-emerald-400" />
            <span>Link Spotify</span>
          </button>
        </div>
      </section>

      {/* Subtle Divider */}
      <div className="h-px bg-gradient-to-r from-transparent via-zinc-800 to-transparent" />

      {/* User Guide Section */}
      <section className="space-y-8">
        <div className="space-y-2">
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
            User Guide
          </h2>
          <p className="text-sm text-zinc-400 leading-relaxed">
            Everything you need to set up Lightbox and make it your own — no tech jargon required.
          </p>
        </div>

        {/* Getting Started Steps */}
        <div className="rounded-3xl bg-zinc-900/75 border border-zinc-800 p-5 sm:p-6 space-y-5">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
              <Wifi className="w-4 h-4" />
            </div>
            <h3 className="text-sm sm:text-base font-bold text-white">
              Getting Started in 3 Easy Steps
            </h3>
          </div>

          <ol className="space-y-4">
            <li className="flex gap-3.5">
              <span className="w-6 h-6 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-300 text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                1
              </span>
              <div className="space-y-1">
                <p className="text-sm font-bold text-white">Plug It In</p>
                <p className="text-xs sm:text-[13px] text-zinc-400 leading-relaxed">
                  Plug the power cable into Lightbox and give it a few seconds to wake up. It
                  automatically connects to home Wi-Fi. If you ever move Lightbox to a new Wi-Fi
                  network, it will create a temporary network called{' '}
                  <span className="text-zinc-200 font-semibold">Lightbox-Setup</span> — just join it
                  on your phone and pick your new Wi-Fi.
                </p>
              </div>
            </li>

            <li className="flex gap-3.5">
              <span className="w-6 h-6 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-300 text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                2
              </span>
              <div className="space-y-1">
                <p className="text-sm font-bold text-white">Connect Your Spotify</p>
                <p className="text-xs sm:text-[13px] text-zinc-400 leading-relaxed">
                  Open{' '}
                  <button
                    type="button"
                    onClick={() => onOpenControls('music')}
                    className="text-emerald-400 hover:text-emerald-300 font-semibold underline underline-offset-2"
                  >
                    Controls → Music
                  </button>{' '}
                  and tap <span className="text-zinc-200 font-semibold">+ Add Account</span>. More
                  than one Spotify account can stay linked at the same time — whoever plays music
                  (on any speaker, phone, or laptop) automatically drives Lightbox.
                </p>
              </div>
            </li>

            <li className="flex gap-3.5">
              <span className="w-6 h-6 rounded-full bg-amber-400/20 border border-amber-400/40 text-amber-300 text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5">
                3
              </span>
              <div className="space-y-1">
                <p className="text-sm font-bold text-white">
                  Preview Here, Then Tap &ldquo;Apply to Lightbox&rdquo;
                </p>
                <p className="text-xs sm:text-[13px] text-zinc-400 leading-relaxed">
                  Every change you make shows up instantly on the live square preview in the
                  Controls view. When you love how it looks, tap the gold{' '}
                  <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                    <Send className="w-3 h-3" /> Apply to Lightbox
                  </span>{' '}
                  button and the real frame updates in a couple of seconds.
                </p>
              </div>
            </li>
          </ol>
        </div>

        {/* Key Features Grid */}
        <div className="space-y-3">
          <h3 className="text-sm sm:text-base font-bold text-white px-1">
            What Lightbox Can Do
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Presets & Ambient Art */}
            <div className="p-5 rounded-2xl bg-zinc-900/70 border border-zinc-800 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-400/15 border border-amber-400/30 flex items-center justify-center text-amber-300">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <h4 className="text-sm font-bold text-white">Moods &amp; Ambient Art</h4>
                </div>
                <p className="text-xs sm:text-[13px] text-zinc-400 leading-relaxed">
                  Set the vibe with one tap — from Ocean Waves and Northern Aurora to Cozy
                  Fireplace, Lava Lamp, Pixel Rain, and Stained Mosaic. Tweak colors, speed, or
                  brightness and save your own custom favorites.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenControls('presets')}
                className="self-start inline-flex items-center gap-1 text-xs font-bold text-amber-300 hover:text-amber-200"
              >
                <span>Browse Presets</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Music & Spotify Sync */}
            <div className="p-5 rounded-2xl bg-zinc-900/70 border border-zinc-800 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                    <Music2 className="w-4 h-4" />
                  </div>
                  <h4 className="text-sm font-bold text-white">Live Music &amp; Spotify Sync</h4>
                </div>
                <p className="text-xs sm:text-[13px] text-zinc-400 leading-relaxed">
                  Built-in microphones listen to the room so Lightbox dances live to any speaker.
                  When Spotify is playing, it automatically switches to Music Mode, pulls colors
                  from the album cover, and can display the cover art right on the frame with 5
                  visualizer styles.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenControls('music')}
                className="self-start inline-flex items-center gap-1 text-xs font-bold text-emerald-400 hover:text-emerald-300"
              >
                <span>Open Music &amp; Spotify</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Custom Signs & Messages */}
            <div className="p-5 rounded-2xl bg-zinc-900/70 border border-zinc-800 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-pink-500/15 border border-pink-500/30 flex items-center justify-center text-pink-400">
                    <Type className="w-4 h-4" />
                  </div>
                  <h4 className="text-sm font-bold text-white">Custom Notes &amp; Marquee Signs</h4>
                </div>
                <p className="text-xs sm:text-[13px] text-zinc-400 leading-relaxed">
                  Display a centered note or a scrolling marquee message — great for hosting,
                  reminders, or little hello messages. Pick from 4 fonts, 3 sizes, custom colors or
                  rainbow text, and animated backgrounds.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenControls('text')}
                className="self-start inline-flex items-center gap-1 text-xs font-bold text-pink-300 hover:text-pink-200"
              >
                <span>Write a Message</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Ambient Clock & Live Weather */}
            <div className="p-5 rounded-2xl bg-zinc-900/70 border border-zinc-800 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
                    <Clock className="w-4 h-4" />
                  </div>
                  <h4 className="text-sm font-bold text-white">Ambient Clock &amp; Weather</h4>
                </div>
                <p className="text-xs sm:text-[13px] text-zinc-400 leading-relaxed">
                  Turn Lightbox into a glowing desk or wall clock with 4 styles (including an
                  analog watch face), today&apos;s date, and live outdoor temperature for Brooklyn —
                  or search any city you like.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenControls('customize')}
                className="self-start inline-flex items-center gap-1 text-xs font-bold text-sky-300 hover:text-sky-200"
              >
                <span>Clock &amp; Weather Settings</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Live NYC Subway Board */}
            <div className="p-5 rounded-2xl bg-zinc-900/70 border border-zinc-800 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-orange-500/15 border border-orange-500/30 flex items-center justify-center text-orange-400">
                    <TrainFront className="w-4 h-4" />
                  </div>
                  <h4 className="text-sm font-bold text-white">Live NYC Subway Departures</h4>
                </div>
                <p className="text-xs sm:text-[13px] text-zinc-400 leading-relaxed">
                  Glance at real-time MTA train arrivals before walking out the door. Pick your
                  home station and choose Manhattan-bound, Brooklyn-bound, or both directions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenControls('customize')}
                className="self-start inline-flex items-center gap-1 text-xs font-bold text-orange-300 hover:text-orange-200"
              >
                <span>Choose Your Station</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Everyday Smart Touches */}
            <div className="p-5 rounded-2xl bg-zinc-900/70 border border-zinc-800 flex flex-col justify-between gap-3">
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400">
                    <Hand className="w-4 h-4" />
                  </div>
                  <h4 className="text-sm font-bold text-white">Tap, Rotate &amp; Smart Schedules</h4>
                </div>
                <p className="text-xs sm:text-[13px] text-zinc-400 leading-relaxed">
                  Gently <span className="text-zinc-200 font-semibold">double-tap the frame</span>{' '}
                  to cycle through favorite modes without your phone. You can also rotate Lightbox
                  on a desk or wall, enable automatic nighttime dimming (11 PM – 7 AM), or show
                  morning trains automatically on weekdays.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenControls('customize')}
                className="self-start inline-flex items-center gap-1 text-xs font-bold text-purple-300 hover:text-purple-200"
              >
                <span>Adjust Smart Rules</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Helpful Little Tips */}
        <div className="rounded-2xl bg-zinc-900/50 border border-zinc-800/80 p-5 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
            Good to Know
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-zinc-400 leading-relaxed">
            <div className="flex items-start gap-2.5">
              <Power className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <p>
                <span className="text-zinc-200 font-semibold">Turning Off:</span> Tap the gold{' '}
                <span className="text-zinc-200">ON / OFF</span> button in the top corner anytime,
                or simply unplug the power cable to move it.
              </p>
            </div>
            <div className="flex items-start gap-2.5">
              <Moon className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <p>
                <span className="text-zinc-200 font-semibold">Easy on the Eyes:</span> Use the
                brightness slider right under the preview — or let automatic night dimming soften
                it at bedtime.
              </p>
            </div>
            <div className="flex items-start gap-2.5">
              <Sliders className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <p>
                <span className="text-zinc-200 font-semibold">Tip for Your Phone:</span> Add this
                page to your Home Screen from Safari or Chrome so Lightbox opens like a native app.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
