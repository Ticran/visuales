/** Lo que una escena recibe en cada frame. MIDI (fase 2) alimentará este mismo objeto. */
export interface Features {
  /** Volumen general normalizado 0..1. */
  level: number;
  /** Energía por banda, normalizada y suavizada, 0..1. */
  bass: number;
  mid: number;
  high: number;
  /** true solo en el frame en que se detectó un golpe. */
  beat: boolean;
  /** Sube a 1 en cada golpe y decae suave hacia 0. */
  beatPulse: number;
  /** Espectro en bytes (0..255), frequencyBinCount valores. */
  spectrum: Uint8Array<ArrayBuffer>;
  /** Forma de onda en bytes (128 = silencio). */
  waveform: Uint8Array<ArrayBuffer>;
}

export interface Palette {
  name: string;
  bg: string;
  fg: string;
  accent: string;
}

export interface Frame {
  ctx: CanvasRenderingContext2D;
  /** Tamaño del canvas en píxeles internos. */
  w: number;
  h: number;
  /** min(w, h): unidad para dimensionar formas independiente de la resolución. */
  unit: number;
  palette: Palette;
  /** Segundos desde el inicio y desde el frame anterior. */
  t: number;
  dt: number;
}

export interface Scene {
  name: string;
  /** Se llama al activar la escena y al cambiar el tamaño del canvas. */
  reset?(frame: Frame): void;
  draw(frame: Frame, f: Features): void;
}

export interface Params {
  scene: number;
  palette: number;
  /** Multiplica la reacción al sonido. 1 = normal. */
  sensitivity: number;
  /** Fracción de la resolución de pantalla a la que se dibuja. */
  renderScale: number;
  blackout: boolean;
  hud: boolean;
  testSignal: boolean;
}
