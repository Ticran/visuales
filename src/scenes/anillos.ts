import type { Scene } from '../engine/types';

interface Ring {
  r: number;
  life: number;
  accent: boolean;
}

const TICKS = 96;
const MAX_RINGS = 24;

/** Anillos concéntricos: el núcleo late con el bajo, cada golpe emite una onda, los agudos dibujan una corona. */
export function anillos(): Scene {
  const rings: Ring[] = [];
  let spin = 0;
  let count = 0;

  return {
    name: 'Anillos',
    reset() {
      rings.length = 0;
    },
    draw({ ctx, w, h, unit, palette, dt }, f) {
      const cx = w / 2;
      const cy = h / 2;
      const lw = Math.max(1, unit / 400);

      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, 0, w, h);

      if (f.beat) {
        rings.push({ r: unit * 0.12, life: 1, accent: count++ % 4 === 0 });
        if (rings.length > MAX_RINGS) rings.shift();
      }

      // Ondas que se expanden y se apagan.
      for (let i = rings.length - 1; i >= 0; i--) {
        const ring = rings[i];
        ring.r += unit * (0.35 + f.level * 0.4) * dt;
        ring.life -= dt * 0.7;
        if (ring.life <= 0) {
          rings.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = ring.life * ring.life;
        ctx.strokeStyle = ring.accent ? palette.accent : palette.fg;
        ctx.lineWidth = lw * (1 + ring.life * 2);
        ctx.beginPath();
        ctx.arc(cx, cy, ring.r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Corona de marcas: el espectro alrededor de un círculo.
      spin += dt * (0.05 + f.high * 0.6);
      const base = unit * 0.24;
      const bins = f.spectrum.length;
      ctx.strokeStyle = palette.fg;
      ctx.lineWidth = lw;
      ctx.beginPath();
      for (let i = 0; i < TICKS; i++) {
        // Escala logarítmica para que los graves no ocupen todo el círculo.
        const bin = Math.floor(Math.pow(bins, (i % (TICKS / 2)) / (TICKS / 2)) - 1);
        const v = f.spectrum[Math.max(0, bin)] / 255;
        const a = spin + (i / TICKS) * Math.PI * 2;
        const len = unit * (0.008 + v * v * 0.12);
        const cos = Math.cos(a);
        const sin = Math.sin(a);
        ctx.moveTo(cx + cos * base, cy + sin * base);
        ctx.lineTo(cx + cos * (base + len), cy + sin * (base + len));
      }
      ctx.stroke();

      // Núcleo: círculo que sigue al bajo, con borde de acento en cada golpe.
      const core = unit * (0.06 + f.bass * 0.1 + f.beatPulse * 0.03);
      ctx.lineWidth = lw * 2;
      ctx.strokeStyle = palette.fg;
      ctx.beginPath();
      ctx.arc(cx, cy, core, 0, Math.PI * 2);
      ctx.stroke();
      if (f.beatPulse > 0.02) {
        ctx.globalAlpha = f.beatPulse;
        ctx.strokeStyle = palette.accent;
        ctx.lineWidth = lw * 3;
        ctx.beginPath();
        ctx.arc(cx, cy, core + lw * 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // Anillo guía fijo que respira con los medios.
      ctx.globalAlpha = 0.25 + f.mid * 0.5;
      ctx.strokeStyle = palette.fg;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(cx, cy, unit * 0.42, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    },
  };
}
