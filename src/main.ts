import './style.css';
import { Engine } from './engine/engine';
import { mountHud } from './engine/hud';
import { anillos } from './scenes/anillos';
import { rejilla } from './scenes/rejilla';
import { poligono } from './scenes/poligono';

const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
const hud = document.querySelector<HTMLElement>('#hud')!;
const start = document.querySelector<HTMLButtonElement>('#start')!;

const engine = new Engine(canvas, [anillos(), rejilla(), poligono()]);
mountHud(hud, engine);

start.addEventListener('click', async () => {
  start.remove();
  engine.start();
  await engine.audio.startMic();
});

function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen();
}

window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const p = engine.params;
  if (/^[1-9]$/.test(e.key)) {
    engine.setScene(Number(e.key) - 1);
    return;
  }
  switch (e.key.toLowerCase()) {
    case 'f': toggleFullscreen(); break;
    case 'h': p.hud = !p.hud; break;
    case '+': case '=': engine.setSensitivity(p.sensitivity * 1.15); break;
    case '-': case '_': engine.setSensitivity(p.sensitivity / 1.15); break;
    case 'c': engine.setPalette(p.palette + 1); break;
    case 'b': p.blackout = !p.blackout; break;
    case 't': engine.setTestSignal(!p.testSignal); break;
    case '[': engine.setRenderScale(p.renderScale - 0.25); break;
    case ']': engine.setRenderScale(p.renderScale + 0.25); break;
    default: return;
  }
  e.preventDefault();
});

// Acceso desde la consola para depurar.
(window as unknown as { engine: Engine }).engine = engine;
