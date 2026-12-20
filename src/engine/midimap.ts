// Mapeo de mensajes MIDI a acciones, con "MIDI learn". Puro: testeable sin navegador.

export type MidiMsg = {
  type: 'noteon' | 'noteoff' | 'cc' | 'other';
  channel: number;
  number: number;
  value: number;
};

export function parseMidi(data: Uint8Array): MidiMsg {
  const status = data[0] ?? 0;
  const kind = status & 0xf0;
  const channel = (status & 0x0f) + 1;
  const number = data[1] ?? 0;
  const value = data[2] ?? 0;
  if (status >= 0xf0) return { type: 'other', channel: 0, number: 0, value: 0 };
  if (kind === 0x90 && value > 0) return { type: 'noteon', channel, number, value };
  if (kind === 0x80 || kind === 0x90) return { type: 'noteoff', channel, number, value };
  if (kind === 0xb0) return { type: 'cc', channel, number, value };
  return { type: 'other', channel, number, value };
}

export const ACTIONS = [
  { id: 'scene:1', label: 'Escena 1', kind: 'trigger' },
  { id: 'scene:2', label: 'Escena 2', kind: 'trigger' },
  { id: 'scene:3', label: 'Escena 3', kind: 'trigger' },
  { id: 'scene:next', label: 'Escena siguiente', kind: 'trigger' },
  { id: 'blackout', label: 'Blackout', kind: 'trigger' },
  { id: 'palette:next', label: 'Paleta siguiente', kind: 'trigger' },
  { id: 'noteColor', label: 'Color por nota', kind: 'trigger' },
  { id: 'test', label: 'Señal de prueba', kind: 'trigger' },
  { id: 'hud', label: 'Mostrar panel', kind: 'trigger' },
  { id: 'sensitivity', label: 'Sensibilidad', kind: 'continuous' },
  { id: 'resolution', label: 'Resolución', kind: 'continuous' },
] as const;

export type ActionId = (typeof ACTIONS)[number]['id'];

export interface Source {
  type: 'note' | 'cc';
  channel: number;
  number: number;
}

export interface Binding {
  source: Source;
  action: ActionId;
}

export interface ActionTarget {
  trigger(action: ActionId): void;
  setContinuous(action: ActionId, value: number): void;
}

const isContinuous = (a: ActionId) => ACTIONS.some((x) => x.id === a && x.kind === 'continuous');

/** Convierte 0..127 al rango de cada acción continua. */
export function continuousValue(action: ActionId, v: number): number {
  const t = Math.min(1, Math.max(0, v / 127));
  switch (action) {
    case 'sensitivity':
      return 0.25 * Math.pow(16, t); // 0.25 .. 4, logarítmica
    case 'resolution':
      return 0.25 + t * 0.75;
    default:
      return t;
  }
}

function sourceOf(msg: MidiMsg): Source | null {
  if (msg.type === 'noteon' || msg.type === 'noteoff') return { type: 'note', channel: msg.channel, number: msg.number };
  if (msg.type === 'cc') return { type: 'cc', channel: msg.channel, number: msg.number };
  return null;
}

const sameSource = (a: Source, b: Source) => a.type === b.type && a.channel === b.channel && a.number === b.number;

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export function noteName(n: number): string {
  return `${NOTE_NAMES[n % 12]}${Math.floor(n / 12) - 1}`;
}

export function sourceLabel(s: Source): string {
  return s.type === 'note' ? `nota ${noteName(s.number)} · ch${s.channel}` : `CC ${s.number} · ch${s.channel}`;
}

export class MidiMapper {
  bindings: Binding[];
  learning: ActionId | null = null;
  private readonly lastCC = new Map<string, number>();

  constructor(bindings: Binding[] = []) {
    this.bindings = bindings;
  }

  learn(action: ActionId | null): void {
    this.learning = action;
  }

  unbind(action: ActionId): void {
    this.bindings = this.bindings.filter((b) => b.action !== action);
  }

  bindingFor(action: ActionId): Binding | undefined {
    return this.bindings.find((b) => b.action === action);
  }

  /** Aplica un mensaje. Devuelve true si lo consumió una asignación o el modo aprender. */
  apply(msg: MidiMsg, target: ActionTarget): boolean {
    const source = sourceOf(msg);
    if (!source) return false;

    if (this.learning && msg.type !== 'noteoff') {
      const action = this.learning;
      this.bindings = this.bindings.filter((b) => b.action !== action && !sameSource(b.source, source));
      this.bindings.push({ source, action });
      this.learning = null;
      if (msg.type === 'cc') this.lastCC.set(`${source.channel}:${source.number}`, msg.value);
      return true;
    }

    const matches = this.bindings.filter((b) => sameSource(b.source, source));
    if (matches.length === 0) return false;

    for (const { action } of matches) {
      if (isContinuous(action)) {
        if (msg.type === 'cc') target.setContinuous(action, continuousValue(action, msg.value));
      } else if (msg.type === 'noteon') {
        target.trigger(action);
      } else if (msg.type === 'cc') {
        // Botones CC mandan 127/0; un knob asignado a un disparo actúa al cruzar la mitad hacia arriba.
        const key = `${source.channel}:${source.number}`;
        const prev = this.lastCC.get(key) ?? 0;
        if (prev <= 63 && msg.value > 63) target.trigger(action);
      }
    }
    if (msg.type === 'cc') this.lastCC.set(`${source.channel}:${source.number}`, msg.value);
    return true;
  }
}

const STORAGE_KEY = 'visuales.midi.bindings';
type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem'>;

export function loadBindings(storage: Storage): Binding[] {
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data)) return [];
    return data.filter(
      (b): b is Binding =>
        typeof b === 'object' && b !== null &&
        ACTIONS.some((a) => a.id === (b as Binding).action) &&
        ((b as Binding).source?.type === 'note' || (b as Binding).source?.type === 'cc'),
    );
  } catch {
    return [];
  }
}

export function saveBindings(storage: Storage, bindings: Binding[]): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(bindings));
}
