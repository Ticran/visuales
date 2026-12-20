// Funciones puras de análisis de audio. Sin dependencias del navegador para poder testearlas.

/** Energía promedio (0..1) de los bins de un espectro de bytes entre lowHz y highHz. */
export function bandEnergy(
  spectrum: ArrayLike<number>,
  sampleRate: number,
  fftSize: number,
  lowHz: number,
  highHz: number,
): number {
  const hzPerBin = sampleRate / fftSize;
  const last = spectrum.length - 1;
  const from = Math.min(last, Math.max(0, Math.floor(lowHz / hzPerBin)));
  const to = Math.min(last, Math.max(from, Math.ceil(highHz / hzPerBin) - 1));
  let sum = 0;
  for (let i = from; i <= to; i++) sum += spectrum[i];
  return sum / (to - from + 1) / 255;
}

export interface AutoGainOptions {
  /** Segundos que tarda el pico de referencia en caer ~63% cuando baja el nivel. */
  release?: number;
  /** Nivel mínimo de referencia: evita amplificar el ruido de fondo. */
  floor?: number;
}

/** Normaliza una señal a 0..1 respecto a un pico móvil que sube al instante y baja despacio. */
export class AutoGain {
  private peak: number;
  private readonly release: number;
  private readonly floor: number;

  constructor({ release = 3, floor = 0.05 }: AutoGainOptions = {}) {
    this.release = release;
    this.floor = floor;
    this.peak = floor;
  }

  process(x: number, dt: number): number {
    const decayed = this.peak * Math.exp(-dt / this.release);
    this.peak = Math.max(x, decayed, this.floor);
    return Math.min(1, x / this.peak);
  }
}

export interface BeatOptions {
  /** Cuántas veces sobre el promedio reciente debe estar la energía. */
  threshold?: number;
  /** Tiempo mínimo entre golpes, en ms. */
  cooldownMs?: number;
  /** Constante de tiempo del promedio reciente, en ms. */
  windowMs?: number;
  /** Energía mínima absoluta para considerar un golpe (ignora el silencio). */
  minEnergy?: number;
  /** Tras un golpe, la energía debe bajar de promedio × rearm antes de aceptar otro. */
  rearm?: number;
}

/** Detecta golpes cuando la energía supera al promedio móvil por un factor. */
export class BeatDetector {
  threshold: number;
  private readonly cooldownMs: number;
  private readonly windowMs: number;
  private readonly minEnergy: number;
  private readonly rearm: number;
  private armed = true;
  private avg: number | null = null;
  private lastT: number | null = null;
  private lastBeat = -Infinity;

  constructor({ threshold = 1.4, cooldownMs = 120, windowMs = 1000, minEnergy = 0.02, rearm = 1.1 }: BeatOptions = {}) {
    this.threshold = threshold;
    this.rearm = rearm;
    this.cooldownMs = cooldownMs;
    this.windowMs = windowMs;
    this.minEnergy = minEnergy;
  }

  update(energy: number, timeMs: number): boolean {
    if (this.avg === null || this.lastT === null) {
      this.avg = energy;
      this.lastT = timeMs;
      return false;
    }
    const dt = Math.max(0, timeMs - this.lastT);
    this.lastT = timeMs;

    // Un golpe largo (bombo que decae despacio) no debe contarse dos veces.
    if (!this.armed && energy < this.avg * this.rearm) this.armed = true;
    const beat =
      this.armed &&
      energy > this.minEnergy &&
      energy > this.avg * this.threshold &&
      timeMs - this.lastBeat >= this.cooldownMs;
    if (beat) {
      this.lastBeat = timeMs;
      this.armed = false;
    }

    const alpha = 1 - Math.exp(-dt / this.windowMs);
    this.avg += (energy - this.avg) * alpha;
    return beat;
  }
}

/** Decaimiento exponencial de un pulso: rate = 1/segundos de constante de tiempo. */
export function decayPulse(value: number, dt: number, rate: number): number {
  return value * Math.exp(-dt * rate);
}
