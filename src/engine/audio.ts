import { AutoGain, BeatDetector, SlowFollower, bandEnergy, decayPulse, spectralCentroid, spectralFlatness } from './features';
import { TestSignal } from './testsignal';
import type { Features } from './types';

const FFT_SIZE = 1024;
const BANDS = {
  bass: [20, 150],
  mid: [150, 2000],
  high: [2000, 10000],
} as const;

/** Ataque rápido y caída lenta: evita que las formas tiemblen sin perder el golpe. */
function smooth(prev: number, next: number, dt: number): number {
  const rate = next > prev ? 30 : 6;
  return prev + (next - prev) * (1 - Math.exp(-dt * rate));
}

export type MicStatus = 'off' | 'pidiendo' | 'ok' | 'error';

export class AudioInput {
  readonly ctx: AudioContext;
  private readonly analyser: AnalyserNode;
  private readonly test: TestSignal;
  micStatus: MicStatus = 'off';
  micError = '';

  private readonly gains = { level: new AutoGain(), bass: new AutoGain(), mid: new AutoGain(), high: new AutoGain() };
  private readonly beats = new BeatDetector();
  // Carácter: seguidores lentos. La intensidad usa un auto-gain de 30 s (no el rápido de las bandas)
  // para que un tramo tranquilo después de uno fuerte se lea como tranquilo.
  private readonly noiseF = new SlowFollower(0.4);
  private readonly brightF = new SlowFollower(0.4);
  private readonly intensityGain = new AutoGain({ release: 30, floor: 0.01 });
  private readonly intensityF = new SlowFollower(4);
  private readonly features: Features;

  constructor() {
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = FFT_SIZE;
    this.analyser.smoothingTimeConstant = 0.5;
    this.test = new TestSignal(this.ctx, this.analyser);
    this.features = {
      level: 0,
      bass: 0,
      mid: 0,
      high: 0,
      beat: false,
      beatPulse: 0,
      noisiness: 0,
      brightness: 0,
      intensity: 0,
      spectrum: new Uint8Array(this.analyser.frequencyBinCount),
      waveform: new Uint8Array(this.analyser.fftSize),
    };
  }

  /** Debe llamarse dentro de un gesto del usuario (clic). */
  async startMic(): Promise<void> {
    await this.ctx.resume();
    this.micStatus = 'pidiendo';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      this.ctx.createMediaStreamSource(stream).connect(this.analyser);
      this.micStatus = 'ok';
    } catch (err) {
      this.micStatus = 'error';
      this.micError = err instanceof Error ? err.message : String(err);
    }
  }

  setTestSignal(on: boolean): void {
    if (on) this.test.start();
    else this.test.stop();
  }

  setTestDense(on: boolean): void {
    this.test.setDense(on);
  }

  /** Analiza el audio actual. Devuelve siempre el mismo objeto (sin basura por frame). */
  update(dt: number, timeMs: number, sensitivity: number): Features {
    const f = this.features;
    const sr = this.ctx.sampleRate;
    this.analyser.getByteFrequencyData(f.spectrum);
    this.analyser.getByteTimeDomainData(f.waveform);

    let sum = 0;
    for (let i = 0; i < f.waveform.length; i++) {
      const v = (f.waveform[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / f.waveform.length);
    const rawBass = bandEnergy(f.spectrum, sr, FFT_SIZE, ...BANDS.bass);
    const rawMid = bandEnergy(f.spectrum, sr, FFT_SIZE, ...BANDS.mid);
    const rawHigh = bandEnergy(f.spectrum, sr, FFT_SIZE, ...BANDS.high);

    const k = (x: number) => Math.min(1, x * sensitivity);
    f.level = smooth(f.level, k(this.gains.level.process(rms, dt)), dt);
    f.bass = smooth(f.bass, k(this.gains.bass.process(rawBass, dt)), dt);
    f.mid = smooth(f.mid, k(this.gains.mid.process(rawMid, dt)), dt);
    f.high = smooth(f.high, k(this.gains.high.process(rawHigh, dt)), dt);

    // Más sensibilidad = umbral de golpe más bajo.
    this.beats.threshold = 1 + 0.4 / sensitivity;
    f.beat = this.beats.update(rawBass, timeMs);
    f.beatPulse = f.beat ? 1 : decayPulse(f.beatPulse, dt, 6);

    const flatness = spectralFlatness(f.spectrum, sr, FFT_SIZE, 150, 10000);
    // La planitud de la música real rara vez pasa de ~0.5: se estira para usar todo el rango.
    f.noisiness = this.noiseF.update(Math.min(1, flatness * 2), dt);
    f.brightness = this.brightF.update(spectralCentroid(f.spectrum, sr, FFT_SIZE), dt);
    const loud = this.intensityGain.process(rms, dt);
    f.intensity = this.intensityF.update(Math.min(1, loud * 0.75 + f.noisiness * 0.25), dt);
    return f;
  }
}
