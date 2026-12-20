import { useEffect, useRef } from 'react';
import type { Engine } from '../engine/engine';
import { Panel } from './Panel';
import { useEngine, useFrame } from './useEngine';

export function App({ engine }: { engine: Engine }) {
  const p = useEngine(engine);
  const root = useRef<HTMLDivElement>(null);

  // El acento puede cambiar con cada nota MIDI sin notificar: se copia a una variable CSS por frame.
  let lastAccent = '';
  useFrame(engine, () => {
    const accent = engine.palette.accent;
    if (accent !== lastAccent && root.current) {
      root.current.style.setProperty('--accent', accent);
      lastAccent = accent;
    }
  });

  useEffect(() => {
    document.body.classList.toggle('hide-cursor', engine.started && !p.hud);
  }, [engine.started, p.hud, engine]);

  return (
    <div ref={root} className="absolute inset-0" style={{ ['--accent' as string]: engine.palette.accent }}>
      {!engine.started ? (
        <button
          type="button"
          onClick={() => void engine.start()}
          className="pointer-events-auto absolute inset-0 m-auto h-max w-max bg-neutral-100 px-8 py-4 font-sans text-lg font-semibold tracking-wide text-black hover:bg-[var(--accent)] focus-visible:bg-[var(--accent)] focus-visible:outline-none"
        >
          Clic para empezar
          <span className="mt-1 block text-xs font-normal text-neutral-600">pide permiso de micrófono y MIDI</span>
        </button>
      ) : (
        p.hud && <Panel engine={engine} />
      )}
    </div>
  );
}
