import type { Scene } from '../engine/types';

const ROWS = 14;

/**
 * Carácter: con intensidad baja quedan pocas filas casi quietas; con alta, todas y más deformación.
 * Con aspereza alta la onda se dibuja con más segmentos y en zigzag.
 *
 * Rejilla: líneas horizontales que se deforman con la forma de onda (más cerca del centro, más
 * deformación), verticales que parpadean con los agudos, y una fila de acento en cada golpe.
 */
export function rejilla(): Scene {
  let accentRow = Math.floor(ROWS / 2);
  let accentCol = 0;

  return {
    name: 'Rejilla',
    draw({ ctx, w, h, unit, palette, t }, f) {
      const lw = Math.max(1, (unit / 600) * (1.5 - f.brightness * 0.7));
      const intensity = f.intensity;
      const rough = f.noisiness;
      const segments = 32 + Math.round(rough * 96);
      // Filas activas alrededor del centro según la intensidad.
      const activeHalf = (2 + intensity * (ROWS - 2)) / 2;
      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, 0, w, h);

      const margin = unit * 0.08;
      const gw = w - margin * 2;
      const gh = h - margin * 2;
      const rowGap = gh / (ROWS - 1);
      const cols = Math.max(6, Math.round(gw / rowGap));
      const colGap = gw / cols;

      if (f.beat) {
        accentRow = Math.floor(Math.random() * ROWS);
        accentCol = Math.floor(Math.random() * (cols + 1));
      }

      // Verticales: tenues, parpadean con los agudos.
      ctx.strokeStyle = palette.fg;
      ctx.lineWidth = lw;
      ctx.globalAlpha = 0.08 + f.high * 0.5;
      ctx.beginPath();
      for (let c = 0; c <= cols; c++) {
        const x = margin + c * colGap;
        ctx.moveTo(x, margin);
        ctx.lineTo(x, margin + gh);
      }
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Horizontales deformadas por la forma de onda.
      // La onda cruda de un micrófono es muy chica: se normaliza por su pico y la amplitud la da `level`.
      const wave = f.waveform;
      let peak = 0;
      for (let i = 0; i < wave.length; i++) peak = Math.max(peak, Math.abs(wave[i] - 128));
      const norm = 1 / Math.max(peak, 4);
      const step = wave.length / segments;
      const zig = rough > 0.2 ? rowGap * 0.18 * (rough - 0.2) : 0;
      for (let r = 0; r < ROWS; r++) {
        const y0 = margin + r * rowGap;
        const center = 1 - Math.abs(r / (ROWS - 1) - 0.5) * 2; // 1 en el centro, 0 en los bordes
        const active = Math.abs(r - (ROWS - 1) / 2) <= activeHalf;
        const amp = active
          ? rowGap * (f.level * 0.9 + f.mid * 0.9 + f.beatPulse * 0.5) * (0.25 + center * 0.75) * (0.3 + intensity * 0.9)
          : 0;
        const offset = Math.floor(r * 7 + t * (8 + intensity * 40)) % segments; // cada fila lee otra parte de la onda
        const isAccent = active && r === accentRow && f.beatPulse > 0.05;

        ctx.strokeStyle = isAccent ? palette.accent : palette.fg;
        ctx.globalAlpha = isAccent ? 0.4 + f.beatPulse * 0.6 : active ? 0.35 + center * 0.5 : 0.08;
        ctx.lineWidth = isAccent ? lw * (2 + f.beatPulse * 3) : lw;
        ctx.beginPath();
        for (let s = 0; s <= segments; s++) {
          const sample = wave[Math.floor(((s + offset) % segments) * step)] ?? 128;
          const v = (sample - 128) * norm;
          const x = margin + (s / segments) * gw;
          const y = y0 + v * amp + (active && zig ? (s % 2 ? zig : -zig) * Math.random() : 0);
          if (s === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // Columna de acento que se desvanece tras el golpe.
      if (f.beatPulse > 0.05) {
        ctx.globalAlpha = f.beatPulse * 0.8;
        ctx.strokeStyle = palette.accent;
        ctx.lineWidth = lw * 2;
        const x = margin + accentCol * colGap;
        ctx.beginPath();
        ctx.moveTo(x, margin);
        ctx.lineTo(x, margin + gh);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Marco: se ensancha un poco con el bajo.
      const grow = unit * 0.01 * f.bass;
      ctx.strokeStyle = palette.fg;
      ctx.lineWidth = lw * 2;
      ctx.strokeRect(margin - grow, margin - grow, gw + grow * 2, gh + grow * 2);
    },
  };
}
