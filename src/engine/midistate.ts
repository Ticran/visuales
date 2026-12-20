// Estado musical del MIDI entrante. Puro: sin Web MIDI, testeable con tiempos simulados.

/** Ventana en la que varias notas cuentan como un solo ataque (acordes, strums). */
const ONSET_WINDOW_MS = 30;
const RATE_WINDOW_MS = 1000;
const SUSTAIN_CC = 64;

export class MidiState {
  /** Notas físicamente apretadas. */
  private readonly held = new Set<number>();
  /** Notas soltadas que siguen sonando por el pedal. */
  private readonly sustained = new Set<number>();
  private sustain = false;
  private pendingOnset: number | null = null;
  private lastOnsetMs = -Infinity;
  private readonly recent: number[] = [];

  noteOn(note: number, velocity: number, tMs: number): void {
    this.held.add(note);
    this.sustained.delete(note);
    this.recent.push(tMs);
    const v = velocity / 127;
    if (tMs - this.lastOnsetMs > ONSET_WINDOW_MS) {
      this.lastOnsetMs = tMs;
      this.pendingOnset = v;
    } else if (this.pendingOnset !== null) {
      this.pendingOnset = Math.max(this.pendingOnset, v);
    }
  }

  noteOff(note: number): void {
    if (!this.held.delete(note)) return;
    if (this.sustain) this.sustained.add(note);
  }

  cc(number: number, value: number): void {
    if (number !== SUSTAIN_CC) return;
    this.sustain = value >= 64;
    if (!this.sustain) this.sustained.clear();
  }

  /** Devuelve la fuerza (0..1) del ataque pendiente y lo limpia; null si no hubo. */
  consumeOnset(): number | null {
    const v = this.pendingOnset;
    this.pendingOnset = null;
    return v;
  }

  /** Cantidad de notas sonando (apretadas o sostenidas por el pedal). */
  get sounding(): number {
    return this.held.size + this.sustained.size;
  }

  notesPerSec(tMs: number): number {
    while (this.recent.length && tMs - this.recent[0] > RATE_WINDOW_MS) this.recent.shift();
    return this.recent.length / (RATE_WINDOW_MS / 1000);
  }

  /** Promedio circular (0..12) de las clases de nota que suenan; null si no suena nada. */
  heldPitchClass(): number | null {
    let x = 0;
    let y = 0;
    let n = 0;
    for (const set of [this.held, this.sustained]) {
      for (const note of set) {
        const a = ((note % 12) / 12) * Math.PI * 2;
        x += Math.cos(a);
        y += Math.sin(a);
        n++;
      }
    }
    if (n === 0 || Math.hypot(x, y) < 1e-6) return null;
    const a = Math.atan2(y, x);
    return (((a / (Math.PI * 2)) * 12) % 12 + 12) % 12;
  }

  /** Densidad musical 0..1: mitad por polifonía (6 notas = lleno), mitad por ritmo (8 notas/s). */
  density(tMs: number): number {
    const poly = Math.min(1, this.sounding / 6);
    const rate = Math.min(1, this.notesPerSec(tMs) / 8);
    return poly * 0.5 + rate * 0.5;
  }
}
