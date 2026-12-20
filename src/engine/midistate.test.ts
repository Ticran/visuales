import { describe, it, expect } from 'vitest';
import { MidiState } from './midistate';

describe('MidiState', () => {
  it('un acorde de 4 notas en 10 ms produce un solo ataque con la velocidad máxima', () => {
    const m = new MidiState();
    m.noteOn(60, 60, 0);
    m.noteOn(64, 100, 3);
    m.noteOn(67, 80, 7);
    m.noteOn(72, 90, 10);
    expect(m.consumeOnset()).toBeCloseTo(100 / 127, 5);
    expect(m.consumeOnset()).toBeNull();
  });

  it('notas del mismo acorde que llegan después de consumir el ataque no lo repiten', () => {
    const m = new MidiState();
    m.noteOn(60, 90, 0);
    expect(m.consumeOnset()).not.toBeNull();
    m.noteOn(64, 90, 20);
    expect(m.consumeOnset()).toBeNull();
    m.noteOn(67, 90, 200);
    expect(m.consumeOnset()).not.toBeNull();
  });

  it('noteOff libera; con sustain se mantienen hasta soltar el pedal', () => {
    const m = new MidiState();
    m.noteOn(60, 90, 0);
    m.noteOn(64, 90, 0);
    expect(m.sounding).toBe(2);
    m.noteOff(60);
    expect(m.sounding).toBe(1);
    m.cc(64, 127); // pedal abajo
    m.noteOff(64);
    expect(m.sounding).toBe(1);
    m.cc(64, 0); // pedal arriba
    expect(m.sounding).toBe(0);
  });

  it('una nota repetida bajo el pedal no se cuenta doble', () => {
    const m = new MidiState();
    m.cc(64, 127);
    m.noteOn(60, 90, 0);
    m.noteOff(60);
    m.noteOn(60, 90, 100);
    expect(m.sounding).toBe(1);
  });

  it('un arpegio de 8 notas por segundo da notesPerSec ≈ 8', () => {
    const m = new MidiState();
    let t = 0;
    for (let i = 0; i < 24; i++) {
      m.noteOn(60 + (i % 4), 90, t);
      m.noteOff(60 + (i % 4));
      t += 125;
    }
    expect(m.notesPerSec(t)).toBeGreaterThanOrEqual(7);
    expect(m.notesPerSec(t)).toBeLessThanOrEqual(9);
    expect(m.notesPerSec(t + 2000)).toBe(0);
  });

  it('el promedio circular de B y C queda entre ambas', () => {
    const m = new MidiState();
    m.noteOn(59, 90, 0); // B
    m.noteOn(60, 90, 0); // C
    const pc = m.heldPitchClass();
    expect(pc).not.toBeNull();
    const dist = Math.min(Math.abs(pc! - 11.5), Math.abs(pc! + 0.5));
    expect(dist).toBeLessThan(0.01);
  });

  it('sin notas no hay clase de nota y la densidad es 0', () => {
    const m = new MidiState();
    expect(m.heldPitchClass()).toBeNull();
    expect(m.density(0)).toBe(0);
  });

  it('un pad grande o un arpegio rápido dan más densidad que una nota sola', () => {
    const one = new MidiState();
    one.noteOn(60, 90, 0);
    const pad = new MidiState();
    [48, 52, 55, 60, 64, 67].forEach((n) => pad.noteOn(n, 90, 0));
    expect(pad.density(100)).toBeGreaterThan(one.density(100) + 0.3);
  });
});
