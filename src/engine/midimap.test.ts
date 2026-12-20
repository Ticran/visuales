import { describe, it, expect } from 'vitest';
import { parseMidi, MidiMapper, continuousValue, loadBindings, saveBindings, type ActionTarget, type ActionId } from './midimap';

function target() {
  const calls: { triggers: ActionId[]; continuous: [ActionId, number][] } = { triggers: [], continuous: [] };
  const t: ActionTarget = {
    trigger: (a) => calls.triggers.push(a),
    setContinuous: (a, v) => calls.continuous.push([a, v]),
  };
  return { t, calls };
}

const msg = (bytes: number[]) => parseMidi(new Uint8Array(bytes));

describe('parseMidi', () => {
  it('reconoce noteOn, noteOff, noteOn con velocidad 0, CC y canal', () => {
    expect(msg([0x90, 60, 100])).toEqual({ type: 'noteon', channel: 1, number: 60, value: 100 });
    expect(msg([0x83, 61, 40])).toEqual({ type: 'noteoff', channel: 4, number: 61, value: 40 });
    expect(msg([0x91, 62, 0])).toEqual({ type: 'noteoff', channel: 2, number: 62, value: 0 });
    expect(msg([0xb0, 21, 64])).toEqual({ type: 'cc', channel: 1, number: 21, value: 64 });
    expect(msg([0xf8]).type).toBe('other');
  });
});

describe('continuousValue', () => {
  it('sensibilidad en escala logarítmica 0.25 / ~1 / 4', () => {
    expect(continuousValue('sensitivity', 0)).toBeCloseTo(0.25, 5);
    expect(continuousValue('sensitivity', 64)).toBeCloseTo(1, 1);
    expect(continuousValue('sensitivity', 127)).toBeCloseTo(4, 5);
  });
});

describe('MidiMapper', () => {
  it('una nota asignada a scene:2 dispara la acción y se consume (también su noteOff)', () => {
    const m = new MidiMapper([{ source: { type: 'note', channel: 1, number: 36 }, action: 'scene:2' }]);
    const { t, calls } = target();
    expect(m.apply(msg([0x90, 36, 100]), t)).toBe(true);
    expect(m.apply(msg([0x80, 36, 0]), t)).toBe(true);
    expect(calls.triggers).toEqual(['scene:2']);
  });

  it('un mensaje sin asignar no se consume', () => {
    const m = new MidiMapper([]);
    const { t, calls } = target();
    expect(m.apply(msg([0x90, 60, 100]), t)).toBe(false);
    expect(calls.triggers).toEqual([]);
  });

  it('un CC continuo manda el valor mapeado', () => {
    const m = new MidiMapper([{ source: { type: 'cc', channel: 1, number: 21 }, action: 'sensitivity' }]);
    const { t, calls } = target();
    m.apply(msg([0xb0, 21, 127]), t);
    expect(calls.continuous[0][0]).toBe('sensitivity');
    expect(calls.continuous[0][1]).toBeCloseTo(4, 5);
  });

  it('un CC asignado a un disparo actúa solo al cruzar hacia arriba la mitad', () => {
    const m = new MidiMapper([{ source: { type: 'cc', channel: 1, number: 40 }, action: 'blackout' }]);
    const { t, calls } = target();
    for (const v of [0, 30, 70, 90, 127, 20, 100]) m.apply(msg([0xb0, 40, v]), t);
    expect(calls.triggers).toEqual(['blackout', 'blackout']);
  });

  it('aprender asigna el próximo mensaje y reemplaza asignaciones previas', () => {
    const m = new MidiMapper([{ source: { type: 'note', channel: 1, number: 60 }, action: 'hud' }]);
    const { t, calls } = target();
    m.learn('blackout');
    expect(m.learning).toBe('blackout');
    expect(m.apply(msg([0x90, 60, 100]), t)).toBe(true); // la nota 60 pasa de hud a blackout
    expect(m.learning).toBeNull();
    expect(calls.triggers).toEqual([]); // aprender no dispara
    expect(m.bindings).toEqual([{ source: { type: 'note', channel: 1, number: 60 }, action: 'blackout' }]);
    m.learn('blackout');
    m.apply(msg([0xb0, 7, 10]), t);
    expect(m.bindings).toEqual([{ source: { type: 'cc', channel: 1, number: 7 }, action: 'blackout' }]);
  });

  it('aprender ignora noteOff y mensajes de reloj', () => {
    const m = new MidiMapper([]);
    const { t } = target();
    m.learn('test');
    m.apply(msg([0x80, 60, 0]), t);
    m.apply(msg([0xf8]), t);
    expect(m.learning).toBe('test');
  });

  it('unbind borra la asignación de una acción', () => {
    const m = new MidiMapper([{ source: { type: 'note', channel: 1, number: 60 }, action: 'hud' }]);
    m.unbind('hud');
    expect(m.bindings).toEqual([]);
  });
});

describe('persistencia', () => {
  it('ida y vuelta por un storage simulado; datos corruptos dan lista vacía', () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    const b = [{ source: { type: 'cc' as const, channel: 2, number: 74 }, action: 'resolution' as const }];
    saveBindings(storage, b);
    expect(loadBindings(storage)).toEqual(b);
    store.set('visuales.midi.bindings', '{no es json');
    expect(loadBindings(storage)).toEqual([]);
  });
});
