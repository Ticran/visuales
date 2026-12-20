import { useRef } from 'react';
import type { Engine } from '../engine/engine';
import type { Features } from '../engine/types';
import { useFrame } from './useEngine';

const ROWS: { key: keyof Features; label: string; hint: string }[] = [
  { key: 'bass', label: 'bajo', hint: '20–150 Hz' },
  { key: 'mid', label: 'medio', hint: '150 Hz–2 kHz' },
  { key: 'high', label: 'agudo', hint: '2–10 kHz' },
  { key: 'intensity', label: 'intensidad', hint: 'relajado ↔ a fondo (lento, suma MIDI)' },
  { key: 'noisiness', label: 'aspereza', hint: 'tono limpio ↔ ruido / mezcla densa' },
  { key: 'brightness', label: 'brillo', hint: 'grave ↔ agudo' },
];

/** Medidores a 60 fps: escriben en el DOM por refs, sin re-render de React. */
export function Meters({ engine }: { engine: Engine }) {
  const bars = useRef<(HTMLDivElement | null)[]>([]);
  const beat = useRef<HTMLSpanElement>(null);
  const fps = useRef<HTMLSpanElement>(null);
  const flash = useRef(0);

  useFrame(engine, (f) => {
    if (!f) return;
    ROWS.forEach((row, i) => {
      const el = bars.current[i];
      if (el) el.style.transform = `scaleX(${Math.min(1, Math.max(0, f[row.key] as number))})`;
    });
    if (f.beat) flash.current = 6;
    if (beat.current) beat.current.style.opacity = flash.current > 0 ? '1' : '0.15';
    flash.current = Math.max(0, flash.current - 1);
    if (fps.current) fps.current.textContent = engine.fps.toFixed(0);
  });

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-neutral-400">
        <span>
          <span ref={fps} className="text-neutral-100">0</span> fps
        </span>
        <span className="flex items-center gap-1.5">
          golpe
          <span ref={beat} className="inline-block size-2.5 rounded-full bg-[var(--accent)] opacity-15" />
        </span>
      </div>
      {ROWS.map((row, i) => (
        <div key={row.key} className="grid grid-cols-[5.5rem_1fr] items-center gap-2" title={row.hint}>
          <span className="text-neutral-400">{row.label}</span>
          <div className="h-1.5 overflow-hidden bg-white/10">
            <div
              ref={(el) => {
                bars.current[i] = el;
              }}
              className="h-full origin-left bg-[var(--accent)]"
              style={{ transform: 'scaleX(0)' }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
