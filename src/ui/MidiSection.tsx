import { useRef } from 'react';
import type { Engine } from '../engine/engine';
import { ACTIONS, noteName, sourceLabel } from '../engine/midimap';
import { useEngine, useFrame } from './useEngine';

const STATUS: Record<string, string> = {
  off: 'apagado',
  pidiendo: 'pidiendo permiso…',
  ok: 'listo',
  'sin soporte': 'este navegador no soporta Web MIDI (usa Chrome)',
  error: 'error',
};

export function MidiSection({ engine }: { engine: Engine }) {
  useEngine(engine);
  const { midi, mapper } = engine;
  const monitor = useRef<HTMLDivElement>(null);
  const activity = useRef<HTMLDivElement>(null);

  // Monitor en vivo de la última señal y de lo que está sonando, sin re-render.
  useFrame(engine, () => {
    const m = midi.last;
    if (monitor.current) {
      const age = performance.now() - midi.lastAt;
      monitor.current.style.opacity = m ? String(Math.max(0.35, 1 - age / 3000)) : '0.35';
      monitor.current.textContent = !m
        ? 'toca algo en tu aparato MIDI…'
        : m.type === 'cc'
          ? `CC ${m.number} = ${m.value} · ch${m.channel}`
          : `${m.type === 'noteon' ? 'nota' : 'suelta'} ${noteName(m.number)} vel ${m.value} · ch${m.channel}`;
    }
    if (activity.current) {
      const now = performance.now();
      activity.current.textContent = `${engine.midiState.sounding} sonando · ${engine.midiState.notesPerSec(now).toFixed(0)} notas/s`;
    }
  });

  return (
    <div className="space-y-2">
      <div className="flex justify-between gap-2">
        <span className={midi.status === 'ok' ? 'text-neutral-200' : 'text-amber-300'}>
          {STATUS[midi.status] ?? midi.status}
          {midi.status === 'error' && midi.error ? ` (${midi.error})` : ''}
          {midi.status === 'error' && (
            <button
              type="button"
              onClick={() => void midi.start()}
              className="ml-2 border border-white/15 px-1.5 py-0.5 text-neutral-200 hover:border-white/40"
              title="Si negaste el permiso, habilítalo en el candado de la barra de direcciones y reintenta"
            >
              reintentar
            </button>
          )}
        </span>
        <span className="truncate text-neutral-400" title={midi.devices.join(', ')}>
          {midi.status === 'ok' ? (midi.devices.length ? midi.devices.join(', ') : 'sin aparatos conectados') : ''}
        </span>
      </div>
      <div ref={monitor} className="border border-white/10 px-2 py-1 text-neutral-100" />
      <div ref={activity} className="text-neutral-400" />

      <details className="group" open={mapper.learning !== null || undefined}>
        <summary className="cursor-pointer select-none text-neutral-400 hover:text-neutral-100">
          Asignaciones (MIDI learn) · {mapper.bindings.length}
        </summary>
        <ul className="mt-1.5 space-y-0.5">
          {ACTIONS.map((a) => {
            const binding = mapper.bindingFor(a.id);
            const learning = mapper.learning === a.id;
            return (
              <li key={a.id} className="grid grid-cols-[7.5rem_1fr_auto_auto] items-center gap-1.5">
                <span className="truncate">
                  {a.label}
                  {a.kind === 'continuous' && <span className="text-neutral-500"> ↕</span>}
                </span>
                <span className={binding ? 'truncate text-[var(--accent)]' : 'text-neutral-600'}>
                  {learning ? 'esperando…' : binding ? sourceLabel(binding.source) : '—'}
                </span>
                <button
                  type="button"
                  onClick={() => engine.learn(learning ? null : a.id)}
                  className={`px-1.5 py-0.5 border ${learning ? 'border-[var(--accent)] text-[var(--accent)] animate-pulse' : 'border-white/15 hover:border-white/40'}`}
                >
                  {learning ? 'cancelar' : 'aprender'}
                </button>
                <button
                  type="button"
                  disabled={!binding}
                  onClick={() => engine.unbind(a.id)}
                  aria-label={`Borrar asignación de ${a.label}`}
                  className="px-1 text-neutral-500 hover:text-red-400 disabled:invisible"
                >
                  ✕
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mt-1.5 text-neutral-500">
          Elige una acción, pulsa «aprender» y toca una tecla, pad, knob o fader. Las marcadas con ↕ van mejor con un knob o fader.
        </p>
      </details>
    </div>
  );
}
