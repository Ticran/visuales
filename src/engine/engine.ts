import { AudioInput } from './audio';
import { PALETTES } from './palettes';
import type { Features, Frame, Params, Scene } from './types';

const FADE_SEC = 0.35;

/**
 * Motor visual: bucle de dibujo, escena activa y parámetros.
 * No depende de ningún framework; una UI externa solo lee/escribe `params`
 * y llama a los métodos públicos.
 */
export class Engine {
  readonly params: Params = {
    scene: 0,
    palette: 0,
    sensitivity: 1,
    renderScale: 1,
    blackout: false,
    hud: true,
    testSignal: false,
  };
  readonly audio = new AudioInput();
  fps = 0;
  /** Últimas features calculadas, para el HUD. */
  features: Features | null = null;

  private readonly canvas: HTMLCanvasElement;
  private readonly scenes: Scene[];
  private frame: Frame;
  private startMs = 0;
  private lastMs = 0;
  private running = false;
  /** Opacidad de la capa negra encima de todo (fundidos y blackout). */
  private veil = 1;
  private pendingScene: number | null = null;
  private fpsAcc = 0;
  private fpsFrames = 0;

  constructor(canvas: HTMLCanvasElement, scenes: Scene[]) {
    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    if (!ctx) throw new Error('Canvas 2D no disponible');
    this.canvas = canvas;
    this.scenes = scenes;
    this.frame = { ctx, w: 0, h: 0, unit: 0, palette: PALETTES[0], t: 0, dt: 0 };
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  get sceneNames(): string[] {
    return this.scenes.map((s) => s.name);
  }

  get scene(): Scene {
    return this.scenes[this.params.scene];
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.startMs = this.lastMs = performance.now();
    this.resetScene();
    requestAnimationFrame((ms) => this.tick(ms));
  }

  /** Cambia de escena con un fundido corto a negro. */
  setScene(index: number): void {
    if (index < 0 || index >= this.scenes.length) return;
    if (index === this.params.scene && this.pendingScene === null) return;
    this.pendingScene = index;
  }

  setPalette(index: number): void {
    this.params.palette = ((index % PALETTES.length) + PALETTES.length) % PALETTES.length;
    this.frame.palette = PALETTES[this.params.palette];
    this.resetScene();
  }

  setRenderScale(scale: number): void {
    this.params.renderScale = Math.min(1, Math.max(0.25, Math.round(scale * 4) / 4));
    this.resize();
  }

  setSensitivity(value: number): void {
    this.params.sensitivity = Math.min(4, Math.max(0.25, Math.round(value * 100) / 100));
  }

  setTestSignal(on: boolean): void {
    this.params.testSignal = on;
    this.audio.setTestSignal(on);
  }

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
    if (this.running) this.resetScene();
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
    this.features = f;

    // Fundido: con escena pendiente o blackout, el velo va a 1; si no, a 0.
    const target = this.pendingScene !== null || this.params.blackout ? 1 : 0;
    const step = dt / FADE_SEC;
    this.veil = target > this.veil ? Math.min(1, this.veil + step * 2) : Math.max(0, this.veil - step);
    if (this.pendingScene !== null && this.veil >= 1) {
      this.params.scene = this.pendingScene;
      this.pendingScene = null;
      this.resetScene();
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
}
