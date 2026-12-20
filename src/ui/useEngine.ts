import { useEffect, useSyncExternalStore } from 'react';
import type { Engine } from '../engine/engine';
import type { Features } from '../engine/types';

/** Re-renderiza cuando el motor notifica un cambio de estado (no en cada frame). */
export function useEngine(engine: Engine) {
  useSyncExternalStore(engine.subscribe, () => engine.version);
  return engine.params;
}

/**
 * Corre `fn` en cada frame sin pasar por el estado de React: para medidores que
 * escriben directamente en el DOM a través de refs.
 */
export function useFrame(engine: Engine, fn: (f: Features | null) => void): void {
  useEffect(() => {
    let id = 0;
    const loop = () => {
      fn(engine.features);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
    // fn se define en cada render; el bucle usa la primera, que solo lee refs y el motor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine]);
}
