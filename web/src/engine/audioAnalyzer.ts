import { AudioFrame } from '../types/lightbox';

/**
 * Dual-mode audio analyzer for upfront browser testing:
 *  1) Live Microphone FFT via Web Audio API (listens to Echo Dot / room music!)
 *  2) Built-in synthetic beat generator so you can preview Music Sync without mic permission
 *
 * Mirrors the exact 16-band logarithmic FFT + AGC + beat onset envelope implemented
 * in firmware/include/audio_dsp.h for the Waveshare ESP32-S3 dual-mic array.
 */
export class LightboxAudioAnalyzer {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private stream: MediaStream | null = null;
  private freqData: Uint8Array<ArrayBuffer> | null = null;

  private smoothBands = new Float32Array(16);
  private runningAvgEnergy = 0.15;
  private agcPeak = 0.35;
  private beatDecay = 0;
  private lastBeatTime = 0;

  public mode: 'off' | 'mic' | 'demo_beat' = 'demo_beat';

  async startMic(): Promise<void> {
    this.stopMic();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
    const ctx = new AudioContext();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    analyser.smoothingTimeConstant = 0.65;
    source.connect(analyser);

    this.ctx = ctx;
    this.analyser = analyser;
    this.stream = stream;
    this.freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
    this.mode = 'mic';
  }

  stopMic(): void {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.analyser = null;
    this.freqData = null;
    if (this.mode === 'mic') {
      this.mode = 'off';
    }
  }

  setMode(mode: 'off' | 'demo_beat') {
    this.stopMic();
    this.mode = mode;
  }

  sample(nowMs: number, sensitivity: number): AudioFrame {
    if (this.mode === 'mic' && this.analyser && this.freqData) {
      return this.sampleMic(nowMs, sensitivity);
    }
    if (this.mode === 'demo_beat') {
      return this.sampleDemoBeat(nowMs, sensitivity);
    }
    this.beatDecay *= 0.9;
    return {
      bands: Array(16).fill(0),
      bass: 0,
      mid: 0,
      treble: 0,
      energy: 0,
      beat: false,
      beatDecay: this.beatDecay,
    };
  }

  private sampleMic(nowMs: number, sensitivity: number): AudioFrame {
    const analyser = this.analyser!;
    const data = this.freqData!;
    analyser.getByteFrequencyData(data);

    // Map 256 FFT bins into 16 logarithmic frequency bands (sub-bass -> crisp treble)
    const rawBands = new Array<number>(16).fill(0);
    let binStart = 1;
    let frameMax = 0.05;

    for (let b = 0; b < 16; b++) {
      const span = Math.max(1, Math.floor(Math.pow(1.36, b)));
      const binEnd = Math.min(data.length, binStart + span);
      let sum = 0;
      for (let i = binStart; i < binEnd; i++) {
        sum += data[i] / 255;
      }
      const avg = sum / Math.max(1, binEnd - binStart);
      rawBands[b] = avg;
      if (avg > frameMax) frameMax = avg;
      binStart = binEnd;
    }

    // Dynamic Auto-Gain Control (AGC) so quiet dinner music and loud party music both look great
    this.agcPeak = this.agcPeak * 0.985 + Math.max(frameMax, 0.12) * 0.015;
    const gain = (sensitivity / Math.max(0.14, this.agcPeak)) * 0.85;

    for (let b = 0; b < 16; b++) {
      const scaled = Math.min(1, Math.max(0, rawBands[b] * gain - 0.04));
      this.smoothBands[b] =
        scaled > this.smoothBands[b]
          ? this.smoothBands[b] * 0.35 + scaled * 0.65
          : this.smoothBands[b] * 0.78 + scaled * 0.22;
    }

    const bands = Array.from(this.smoothBands);
    const bass = (bands[0] + bands[1] + bands[2] + bands[3]) / 4;
    const mid = (bands[4] + bands[5] + bands[6] + bands[7] + bands[8] + bands[9]) / 6;
    const treble = (bands[10] + bands[11] + bands[12] + bands[13] + bands[14] + bands[15]) / 6;
    const energy = bass * 0.5 + mid * 0.35 + treble * 0.15;

    // Beat onset detection on bass energy spikes
    this.runningAvgEnergy = this.runningAvgEnergy * 0.94 + bass * 0.06;
    let beat = false;
    if (
      bass > this.runningAvgEnergy * 1.38 &&
      bass > 0.22 &&
      nowMs - this.lastBeatTime > 210
    ) {
      beat = true;
      this.lastBeatTime = nowMs;
      this.beatDecay = 1.0;
    } else {
      this.beatDecay *= 0.86;
    }

    return { bands, bass, mid, treble, energy, beat, beatDecay: this.beatDecay };
  }

  private sampleDemoBeat(nowMs: number, sensitivity: number): AudioFrame {
    // Realistic 116 BPM synthwave/indie groove for instant previewing
    const t = nowMs / 1000;
    const bpm = 116;
    const beatPos = (t * bpm) / 60;
    const beatFrac = beatPos - Math.floor(beatPos);
    const kick = Math.exp(-beatFrac * 7.5);
    const snareFrac = (beatPos + 0.5) - Math.floor(beatPos + 0.5);
    const snare = Math.floor(beatPos) % 2 === 1 ? Math.exp(-snareFrac * 9.0) * 0.8 : 0;
    const hatFrac = (beatPos * 2) - Math.floor(beatPos * 2);
    const hat = Math.exp(-hatFrac * 14) * 0.55;

    const bands: number[] = [];
    for (let i = 0; i < 16; i++) {
      let val = 0;
      if (i < 4) {
        val = kick * (1 - i * 0.14) + 0.12 * Math.sin(t * 2.1 + i);
      } else if (i < 10) {
        val =
          snare * 0.65 +
          (0.32 + 0.28 * Math.sin(t * 3.4 + i * 0.9)) *
            (0.6 + 0.4 * Math.sin(t * 0.8 + i * 0.4));
      } else {
        val = hat * 0.8 + 0.2 * Math.sin(t * 6.5 + i * 1.3) + 0.12;
      }
      val = Math.max(0, Math.min(1, val * Math.min(1.5, sensitivity * 0.85)));
      this.smoothBands[i] = this.smoothBands[i] * 0.45 + val * 0.55;
      bands.push(this.smoothBands[i]);
    }

    const bass = (bands[0] + bands[1] + bands[2] + bands[3]) / 4;
    const mid = (bands[4] + bands[5] + bands[6] + bands[7] + bands[8] + bands[9]) / 6;
    const treble = (bands[10] + bands[11] + bands[12] + bands[13] + bands[14] + bands[15]) / 6;
    const energy = bass * 0.5 + mid * 0.35 + treble * 0.15;

    const beat = beatFrac < 0.08 && nowMs - this.lastBeatTime > 260;
    if (beat) {
      this.lastBeatTime = nowMs;
      this.beatDecay = 1.0;
    } else {
      this.beatDecay *= 0.88;
    }

    return { bands, bass, mid, treble, energy, beat, beatDecay: this.beatDecay };
  }
}
