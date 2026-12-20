import { describe, it, expect } from 'vitest';
import { bandEnergy, AutoGain, BeatDetector, decayPulse, spectralFlatness, spectralCentroid, SlowFollower } from './features';

const SR = 48000;
const FFT = 1024; // 512 bins, ~46.9 Hz por bin

function spectrumWith(fill: (hz: number) => number): Uint8Array {
  const bins = new Uint8Array(FFT / 2);
  for (let i = 0; i < bins.length; i++) bins[i] = fill((i * SR) / FFT);
  return bins;
}

describe('bandEnergy', () => {
  it('devuelve 0..1 según la energía dentro de la banda', () => {
    const s = spectrumWith((hz) => (hz < 150 ? 255 : 0));
    expect(bandEnergy(s, SR, FFT, 20, 150)).toBeCloseTo(1, 1);
    expect(bandEnergy(s, SR, FFT, 2000, 10000)).toBe(0);
  });

  it('incluye al menos un bin aunque la banda sea más angosta que un bin', () => {
    const s = spectrumWith(() => 128);
    expect(bandEnergy(s, SR, FFT, 20, 30)).toBeCloseTo(128 / 255, 3);
  });
});

describe('AutoGain', () => {
  it('normaliza un nivel constante hacia 1', () => {
    const g = new AutoGain();
    let out = 0;
    for (let i = 0; i < 60; i++) out = g.process(0.2, 1 / 60);
    expect(out).toBeGreaterThan(0.95);
    expect(out).toBeLessThanOrEqual(1);
  });

  it('no amplifica ruido de fondo por debajo del piso', () => {
    const g = new AutoGain({ floor: 0.05 });
    let out = 0;
    for (let i = 0; i < 600; i++) out = g.process(0.01, 1 / 60);
    expect(out).toBeLessThanOrEqual(0.2 + 1e-9);
  });

  it('se adapta despacio cuando el nivel baja', () => {
    const g = new AutoGain();
    for (let i = 0; i < 60; i++) g.process(0.8, 1 / 60);
    const justAfter = g.process(0.4, 1 / 60);
    expect(justAfter).toBeLessThan(0.6);
    let later = 0;
    for (let i = 0; i < 60 * 10; i++) later = g.process(0.4, 1 / 60);
    expect(later).toBeGreaterThan(0.9);
  });
});

describe('BeatDetector', () => {
  it('detecta un pico de bajo sobre el promedio', () => {
    const b = new BeatDetector({ threshold: 1.4, cooldownMs: 120 });
    let t = 0;
    for (let i = 0; i < 60; i++) expect(b.update(0.2, (t += 16))).toBe(false);
    expect(b.update(0.8, (t += 16))).toBe(true);
  });

  it('respeta el enfriamiento entre golpes', () => {
    const b = new BeatDetector({ threshold: 1.4, cooldownMs: 120 });
    let t = 0;
    for (let i = 0; i < 60; i++) b.update(0.1, (t += 16));
    expect(b.update(0.9, (t += 16))).toBe(true);
    expect(b.update(0.9, (t += 16))).toBe(false);
  });

  it('detecta un bombo periódico', () => {
    const b = new BeatDetector({ threshold: 1.4, cooldownMs: 120 });
    let beats = 0;
    // 120 BPM = un golpe cada 500 ms; el bombo dura ~3 frames
    for (let frame = 0; frame < 60 * 4; frame++) {
      const ms = frame * (1000 / 60);
      const phase = ms % 500;
      const e = phase < 50 ? 0.9 : 0.15;
      if (b.update(e, ms)) beats++;
    }
    expect(beats).toBeGreaterThanOrEqual(7);
    expect(beats).toBeLessThanOrEqual(8);
  });

  it('un bombo largo que decae despacio cuenta como un solo golpe', () => {
    const b = new BeatDetector({ threshold: 1.4, cooldownMs: 120 });
    let beats = 0;
    for (let frame = 0; frame < 60 * 4; frame++) {
      const ms = frame * (1000 / 60);
      const phase = (ms + 250) % 500;
      // ataque instantáneo y caída lineal durante 300 ms
      const e = phase < 300 ? 0.15 + 0.8 * (1 - phase / 300) : 0.15;
      if (b.update(e, ms)) beats++;
    }
    expect(beats).toBeGreaterThanOrEqual(7);
    expect(beats).toBeLessThanOrEqual(8);
  });

  it('no dispara con silencio', () => {
    const b = new BeatDetector();
    let t = 0;
    let any = false;
    for (let i = 0; i < 300; i++) any = b.update(0.001, (t += 16)) || any;
    expect(any).toBe(false);
  });
});

describe('decayPulse', () => {
  it('decae exponencialmente con dt', () => {
    const p = decayPulse(1, 0.1, 8);
    expect(p).toBeLessThan(1);
    expect(p).toBeGreaterThan(0);
    expect(decayPulse(1, 1, 8)).toBeLessThan(0.001);
  });
});

describe('carácter del sonido', () => {
  // Espectro en bytes como el de getByteFrequencyData (escala dB de -100 a -30).
  const flat = spectrumWith(() => 180);
  const peak = spectrumWith((hz) => (hz > 400 && hz < 500 ? 250 : 0));
  const silence = spectrumWith(() => 0);

  it('spectralFlatness: espectro plano ≈ 1, un solo pico ≈ 0, silencio = 0', () => {
    expect(spectralFlatness(flat, SR, FFT, 150, 10000)).toBeGreaterThan(0.95);
    expect(spectralFlatness(peak, SR, FFT, 150, 10000)).toBeLessThan(0.05);
    expect(spectralFlatness(silence, SR, FFT, 150, 10000)).toBe(0);
  });

  it('spectralCentroid: graves → bajo, agudos → alto, silencio = 0', () => {
    const low = spectrumWith((hz) => (hz < 200 ? 220 : 0));
    const high = spectrumWith((hz) => (hz > 5000 && hz < 8000 ? 220 : 0));
    expect(spectralCentroid(low, SR, FFT)).toBeLessThan(0.25);
    expect(spectralCentroid(high, SR, FFT)).toBeGreaterThan(0.8);
    expect(spectralCentroid(silence, SR, FFT)).toBe(0);
  });

  it('SlowFollower sube y baja despacio', () => {
    const s = new SlowFollower(4);
    for (let i = 0; i < 60; i++) s.update(1, 1 / 60);
    expect(s.value).toBeGreaterThan(0.15);
    expect(s.value).toBeLessThan(0.35);
    for (let i = 0; i < 60 * 11; i++) s.update(1, 1 / 60);
    expect(s.value).toBeGreaterThan(0.9);
    for (let i = 0; i < 60; i++) s.update(0, 1 / 60);
    expect(s.value).toBeGreaterThan(0.6);
  });
});
