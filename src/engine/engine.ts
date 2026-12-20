import { AudioInput } from './audio';
import { SlowFollower } from './features';
import { MidiInput } from './midi';
import { MidiMapper, loadBindings, parseMidi, saveBindings, type ActionId, type ActionTarget } from './midimap';
import { MidiState } from './midistate';
import { PALETTES } from './palettes';
import type { Features, Frame, Palette, Params, Scene } from './types';

const FADE_SEC = 0.35;

/**
 * Motor visual: bucle de dibujo, escena activa, parámetros, audio y MIDI.
 * No depende de ningún framework. Una UI externa se suscribe con `subscribe()` y cambia
 * el estado solo a través de los métodos (que notifican); nunca entra en el bucle de dibujo.
 */
export class Engine implements ActionTarget {
  readonly params: Params = {
    scene: 0,
    palette: 0,
    sensitivity: 1,
    renderScale: 1,
    blackout: false,
    hud: true,
    testSignal: false,
    testDense: false,
    noteColor: true,
    noteBeats: true,
  };
  /** Cambia con cada modificación de params/estado; React lo usa como snapshot. */
  version = 0;
  readonly audio = new AudioInput();
  readonly midi: MidiInput;
  readonly midiState = new MidiState();
  readonly mapper: MidiMapper;
  fps = 0;
  /** Últimas features calculadas (para los medidores). */
  features: Features | null = null;
  started = false;

  private readonly listeners = new Set<() => void>();
  private readonly canvas: HTMLCanvasElement;
  private readonly scenes: Scene[];
  private frame: Frame;
  private startMs = 0;
  private lastMs = 0;
  /** Opacidad de la capa negra encima de todo (fundidos y blackout). */
  private veil = 1;
  private pendingScene: number | null = null;
  private fpsAcc = 0;
  private fpsFrames = 0;
  private readonly midiDensity = new SlowFollower(1.5);
  /** Tono del acento por nota; se mantiene el último aunque se suelten las teclas. */
  private noteHue: number | null = null;
  private readonly paletteCache = new Map<string, Palette>();

  constructor(canvas: HTMLCanvasElement, scenes: Scene[]) {
    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    if (!ctx) throw new Error('Canvas 2D no disponible');
    this.canvas = canvas;
    this.scenes = scenes;
    this.frame = { ctx, w: 0, h: 0, unit: 0, palette: PALETTES[0], t: 0, dt: 0 };
    this.mapper = new MidiMapper(loadBindings(localStorage));
    this.midi = new MidiInput(
      (data) => this.handleMidi(data),
      () => this.notify(),
    );
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  // --- Suscripción (para la UI) -------------------------------------------------------

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  notify(): void {
    this.version++;
    for (const fn of this.listeners) fn();
  }

  // --- Estado ------------------------------------------------------------------------

  get sceneNames(): string[] {
    return this.scenes.map((s) => s.name);
  }

  get scene(): Scene {
    return this.scenes[this.params.scene];
  }

  /** Paleta en uso, con el acento por nota si corresponde. */
  get palette(): Palette {
    return this.frame.palette;
  }

  /** Arranca el bucle, el micrófono y el MIDI. Debe llamarse dentro de un clic. */
  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    this.startMs = this.lastMs = performance.now();
    this.resetScene();
    requestAnimationFrame((ms) => this.tick(ms));
    this.notify();
    await Promise.all([this.audio.startMic().then(() => this.notify()), this.midi.start()]);
  }

  /** Cambia de escena con un fundido corto a negro. */
  setScene(index: number): void {
    if (index < 0 || index >= this.scenes.length) return;
    if (index === this.params.scene && this.pendingScene === null) return;
    this.pendingScene = index;
    this.notify();
  }

  setPalette(index: number): void {
    this.params.palette = ((index % PALETTES.length) + PALETTES.length) % PALETTES.length;
    this.updatePalette();
    this.resetScene();
    this.notify();
  }

  setRenderScale(scale: number): void {
    const next = Math.min(1, Math.max(0.25, Math.round(scale * 4) / 4));
    if (next === this.params.renderScale) return;
    this.params.renderScale = next;
    this.resize();
    this.notify();
  }

  setSensitivity(value: number): void {
    this.params.sensitivity = Math.min(4, Math.max(0.25, Math.round(value * 100) / 100));
    this.notify();
  }

  setTestSignal(on: boolean): void {
    this.params.testSignal = on;
    this.audio.setTestSignal(on);
    this.notify();
  }

  setTestDense(on: boolean): void {
    this.params.testDense = on;
    this.audio.setTestDense(on);
    if (on && !this.params.testSignal) this.setTestSignal(true);
    this.notify();
  }

  toggleHud(): void {
    this.params.hud = !this.params.hud;
    this.notify();
  }

  toggleBlackout(): void {
    this.params.blackout = !this.params.blackout;
    this.notify();
  }

  setNoteColor(on: boolean): void {
    this.params.noteColor = on;
    this.updatePalette();
    this.notify();
  }

  setNoteBeats(on: boolean): void {
    this.params.noteBeats = on;
    this.notify();
  }

  // --- MIDI --------------------------------------------------------------------------

  learn(action: ActionId | null): void {
    this.mapper.learn(action);
    this.notify();
  }

  unbind(action: ActionId): void {
    this.mapper.unbind(action);
    saveBindings(localStorage, this.mapper.bindings);
    this.notify();
  }

  /** ActionTarget: acciones de un toque asignadas por MIDI learn. */
  trigger(action: ActionId): void {
    if (action.startsWith('scene:')) {
      const arg = action.slice(6);
      const next = arg === 'next' ? (this.pendingScene ?? this.params.scene) + 1 : Number(arg) - 1;
      this.setScene(next % this.scenes.length);
      return;
    }
    switch (action) {
      case 'blackout': return this.toggleBlackout();
      case 'palette:next': return this.setPalette(this.params.palette + 1);
      case 'noteColor': return this.setNoteColor(!this.params.noteColor);
      case 'test': return this.setTestSignal(!this.params.testSignal);
      case 'hud': return this.toggleHud();
    }
  }

  /** ActionTarget: acciones continuas (knobs/faders). */
  setContinuous(action: ActionId, value: number): void {
    if (action === 'sensitivity') this.setSensitivity(value);
    else if (action === 'resolution') this.setRenderScale(value);
  }

  private handleMidi(data: Uint8Array): void {
    const msg = parseMidi(data);
    const wasLearning = this.mapper.learning;
    const consumed = this.mapper.apply(msg, this);
    if (wasLearning && !this.mapper.learning) {
      saveBindings(localStorage, this.mapper.bindings);
      this.notify();
    }
    if (consumed) return;
    const now = performance.now();
    if (msg.type === 'noteon') this.midiState.noteOn(msg.number, msg.value, now);
    else if (msg.type === 'noteoff') this.midiState.noteOff(msg.number);
    else if (msg.type === 'cc') this.midiState.cc(msg.number, msg.value);
  }

  private updatePalette(): void {
    const base = PALETTES[this.params.palette];
    if (!this.params.noteColor || this.noteHue === null) {
      this.frame.palette = base;
      return;
    }
    const key = `${this.params.palette}:${this.noteHue}`;
    let p = this.paletteCache.get(key);
    if (!p) {
      p = { ...base, name: `${base.name} + nota`, accent: `hsl(${this.noteHue}, 100%, 60%)` };
      this.paletteCache.set(key, p);
    }
    this.frame.palette = p;
  }

  // --- Bucle -------------------------------------------------------------------------

  private resize(): void {
    // DPR limitado a 1: en proyección la nitidez extra no se nota y cuesta mucho en esta GPU.
    const scale = this.params.renderScale;
    const w = Math.max(1, Math.round(window.innerWidth * scale));
    const h = Math.max(1, Math.round(window.innerHeight * scale));
    this.canvas.width = w;
    this.canvas.height = h;
    this.frame.w = w;
    this.frame.h = h;
    this.frame.unit = Math.min(w, h);
    if (this.started) this.resetScene();
  }

  private resetScene(): void {
    const { ctx, w, h, palette } = this.frame;
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, w, h);
    this.scene.reset?.(this.frame);
  }

  private tick(ms: number): void {
    const dt = Math.min(0.1, (ms - this.lastMs) / 1000);
    this.lastMs = ms;
    const fr = this.frame;
    fr.t = (ms - this.startMs) / 1000;
    fr.dt = dt;

    const f = this.audio.update(dt, ms, this.params.sensitivity);
    this.mixMidi(f, dt, ms);
    this.features = f;

    // Fundido: con escena pendiente o blackout, el velo va a 1; si no, a 0.
    const target = this.pendingScene !== null || this.params.blackout ? 1 : 0;
    const step = dt / FADE_SEC;
    this.veil = target > this.veil ? Math.min(1, this.veil + step * 2) : Math.max(0, this.veil - step);
    if (this.pendingScene !== null && this.veil >= 1) {
      this.params.scene = this.pendingScene;
      this.pendingScene = null;
      this.resetScene();
      this.notify();
    }

    if (this.veil < 1) this.scene.draw(fr, f);
    if (this.veil > 0) {
      fr.ctx.globalAlpha = this.veil;
      fr.ctx.fillStyle = '#000';
      fr.ctx.fillRect(0, 0, fr.w, fr.h);
      fr.ctx.globalAlpha = 1;
    }

    this.fpsAcc += dt;
    this.fpsFrames++;
    if (this.fpsAcc >= 0.5) {
      this.fps = this.fpsFrames / this.fpsAcc;
      this.fpsAcc = 0;
      this.fpsFrames = 0;
    }

    requestAnimationFrame((t) => this.tick(t));
  }

  /** Suma el MIDI a las features del audio: golpes por ataque, intensidad por densidad, color por nota. */
  private mixMidi(f: Features, dt: number, ms: number): void {
    const onset = this.midiState.consumeOnset();
    if (onset !== null && this.params.noteBeats) {
      f.beat = true;
      f.beatPulse = Math.max(f.beatPulse, 0.35 + onset * 0.65);
    }
    const density = this.midiDensity.update(this.midiState.density(ms), dt);
    // "O" probabilístico: cualquiera de las dos fuentes puede llevar la intensidad arriba.
    f.intensity = 1 - (1 - f.intensity) * (1 - density);

    const pc = this.midiState.heldPitchClass();
    if (pc !== null) {
      const hue = Math.round(pc * 30) % 360;
      if (hue !== this.noteHue) {
        this.noteHue = hue;
        this.updatePalette();
      }
    }
  }
}
