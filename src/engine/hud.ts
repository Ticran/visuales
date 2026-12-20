import type { Engine } from './engine';
import { PALETTES } from './palettes';

const HELP = '1-9 escena · F pantalla completa · H HUD · +/- sensibilidad · C paleta · B blackout · T prueba · [ ] resolución';

function bar(v: number, width = 16): string {
  const n = Math.round(Math.min(1, Math.max(0, v)) * width);
  return '█'.repeat(n) + '·'.repeat(width - n);
}

/** HUD mínimo en el DOM. Se actualiza 4 veces por segundo para no cargar el bucle de dibujo. */
export function mountHud(el: HTMLElement, engine: Engine): void {
  let beatFlash = 0;
  const render = () => {
    const p = engine.params;
    el.hidden = !p.hud;
    document.body.classList.toggle('hide-cursor', !p.hud);
    if (!p.hud) return;
    const f = engine.features;
    const a = engine.audio;
    const mic =
      a.micStatus === 'ok' ? 'micrófono ✓'
      : a.micStatus === 'error' ? `micrófono ✗ (${a.micError}) — usa T`
      : `micrófono: ${a.micStatus}`;
    const scenes = engine.sceneNames.map((n, i) => (i === p.scene ? `[${i + 1} ${n}]` : ` ${i + 1} ${n} `)).join(' ');
    el.textContent = [
      `${engine.fps.toFixed(0).padStart(3)} fps   ${mic}${p.testSignal ? '   · SEÑAL DE PRUEBA' : ''}${p.blackout ? '   · BLACKOUT' : ''}`,
      scenes,
      `paleta ${PALETTES[p.palette].name}   sensibilidad ${p.sensitivity.toFixed(2)}   resolución ${Math.round(p.renderScale * 100)}%`,
      f ? `bajo  ${bar(f.bass)}   golpe ${beatFlash > 0 ? '●' : '○'}` : '',
      f ? `medio ${bar(f.mid)}` : '',
      f ? `agudo ${bar(f.high)}` : '',
      HELP,
    ].join('\n');
    beatFlash = Math.max(0, beatFlash - 1);
  };
  // Para no perder golpes entre refrescos del HUD, se registran en cada frame.
  const watchBeats = () => {
    if (engine.features?.beat) beatFlash = 2;
    requestAnimationFrame(watchBeats);
  };
  requestAnimationFrame(watchBeats);
  setInterval(render, 250);
  render();
}
