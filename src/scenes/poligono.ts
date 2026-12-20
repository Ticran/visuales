import type { Frame, Scene } from '../engine/types';

function polygon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, sides: number, angle: number, jitter: number): void {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = angle + (i / sides) * Math.PI * 2;
    const x = cx + Math.cos(a) * r + (jitter ? (Math.random() - 0.5) * jitter : 0);
    const y = cy + Math.sin(a) * r + (jitter ? (Math.random() - 0.5) * jitter : 0);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/**
 * Carácter: la intensidad controla el giro y la cantidad de capas (3 a 8); la aspereza desplaza
 * los vértices y acorta la estela.
 *
 * Polígonos anidados que giran: la cantidad de lados sigue a los medios, cada golpe los agranda,
 * y un fundido parcial del fondo deja estela.
 */
export function poligono(): Scene {
  let angle = 0;
  let sides = 3;
  let sidesTarget = 3;
  let sinceChange = 0;

  return {
    name: 'Polígono',
    reset(_frame: Frame) {
      angle = 0;
    },
    draw({ ctx, w, h, unit, palette, dt }, f) {
      const cx = w / 2;
      const cy = h / 2;
      const lw = Math.max(1, (unit / 450) * (1.5 - f.brightness * 0.7));
      const intensity = f.intensity;
      const rough = f.noisiness;
      const layers = 3 + Math.round(intensity * 5);
      const jitter = rough > 0.15 ? unit * 0.03 * rough : 0;

      // Estela: el fondo se pinta semitransparente; más corta con energía o aspereza.
      ctx.globalAlpha = Math.min(0.6, 0.08 + f.level * 0.12 + rough * 0.25);
      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;

      // Los lados cambian como máximo dos veces por segundo, y siempre en un golpe si lo hay.
      sinceChange += dt;
      sidesTarget = 3 + Math.round(f.mid * 5);
      if (sidesTarget !== sides && (f.beat || sinceChange > 0.5)) {
        sides = sidesTarget;
        sinceChange = 0;
      }

      angle += dt * (0.05 + intensity * 0.8 + f.high * 1.0) + f.beatPulse * dt * 2;
      const scale = 1 + f.beatPulse * 0.35 + f.bass * 0.15;

      for (let i = 0; i < layers; i++) {
        const k = 1 - i / layers;
        const r = unit * 0.42 * k * scale;
        const isOuter = i === 0;
        const dir = i % 2 === 0 ? 1 : -1;
        ctx.strokeStyle = isOuter && f.beatPulse > 0.1 ? palette.accent : palette.fg;
        ctx.globalAlpha = isOuter ? 1 : 0.35 + k * 0.5;
        ctx.lineWidth = lw * (isOuter ? 2 + f.beatPulse * 3 : 1);
        polygon(ctx, cx, cy, r, sides, angle * dir * (1 + i * 0.15) - Math.PI / 2, jitter);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Punto central que marca el golpe.
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(cx, cy, lw * (2 + f.beatPulse * 6), 0, Math.PI * 2);
      ctx.fill();
    },
  };
}
