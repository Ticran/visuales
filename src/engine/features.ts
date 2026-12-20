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

// --- Carácter del sonido -------------------------------------------------------------------

/** Rango en dB que usa AnalyserNode por defecto para getByteFrequencyData. */
const MIN_DB = -100;
const MAX_DB = -30;
/** Bins por debajo de este byte se consideran piso de ruido. */
const FLOOR_BYTE = 8;

function byteToDb(v: number): number {
  return MIN_DB + (v / 255) * (MAX_DB - MIN_DB);
}

/**
 * Planitud espectral (0..1): media geométrica / media aritmética de la potencia.
 * Alta para ruido o mezclas densas, baja para tonos limpios. Silencio = 0.
 */
export function spectralFlatness(
  spectrum: ArrayLike<number>,
  sampleRate: number,
  fftSize: number,
  lowHz: number,
  highHz: number,
): number {
  const hzPerBin = sampleRate / fftSize;
  const from = Math.max(1, Math.floor(lowHz / hzPerBin));
  const to = Math.min(spectrum.length - 1, Math.ceil(highHz / hzPerBin));
  let logSum = 0;
  let sum = 0;
  let loud = 0;
  for (let i = from; i <= to; i++) {
    const v = spectrum[i];
    if (v >= FLOOR_BYTE) loud++;
    const db = byteToDb(v);
    // potencia = 10^(dB/10); el logaritmo natural se obtiene sin exponenciar dos veces
    logSum += (db / 10) * Math.LN10;
    sum += Math.pow(10, db / 10);
  }
  const n = to - from + 1;
  if (n <= 0 || loud < n * 0.02) return 0;
  return Math.min(1, Math.exp(logSum / n) / (sum / n));
}

/**
 * Centroide espectral normalizado en escala logarítmica (0 = 100 Hz o menos, 1 = 8 kHz o más).
 * Mide qué tan brillante es el sonido. Silencio = 0.
 */
export function spectralCentroid(
  spectrum: ArrayLike<number>,
  sampleRate: number,
  fftSize: number,
  lowHz = 100,
  highHz = 8000,
): number {
  const hzPerBin = sampleRate / fftSize;
  let weighted = 0;
  let total = 0;
  for (let i = 1; i < spectrum.length; i++) {
    const v = spectrum[i];
    if (v < FLOOR_BYTE) continue;
    const amp = Math.pow(10, byteToDb(v) / 20);
    weighted += amp * i * hzPerBin;
    total += amp;
  }
  if (total === 0) return 0;
  const hz = weighted / total;
  return Math.min(1, Math.max(0, Math.log(hz / lowHz) / Math.log(highHz / lowHz)));
}

/** Seguidor lento (filtro de primer orden) con constante de tiempo en segundos. */
export class SlowFollower {
  value = 0;
  constructor(private readonly tau: number) {}

  update(x: number, dt: number): number {
    this.value += (x - this.value) * (1 - Math.exp(-dt / this.tau));
    return this.value;
  }
}
