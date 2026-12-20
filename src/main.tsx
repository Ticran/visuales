import './style.css';
import { createRoot } from 'react-dom/client';
import { Engine } from './engine/engine';
import { anillos } from './scenes/anillos';
import { rejilla } from './scenes/rejilla';
import { poligono } from './scenes/poligono';
import { App } from './ui/App';

const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
const engine = new Engine(canvas, [anillos(), rejilla(), poligono()]);

createRoot(document.querySelector('#ui')!).render(<App engine={engine} />);

function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen();
}

window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  // No robar teclas a los controles del panel (sliders, etc.).
  const el = e.target as HTMLElement | null;
  if (el && (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA')) return;
  const p = engine.params;
  if (/^[1-9]$/.test(e.key)) {
    engine.setScene(Number(e.key) - 1);
    return;
  }
  switch (e.key.toLowerCase()) {
    case 'f': toggleFullscreen(); break;
    case 'h': engine.toggleHud(); break;
    case '+': case '=': engine.setSensitivity(p.sensitivity * 1.15); break;
    case '-': case '_': engine.setSensitivity(p.sensitivity / 1.15); break;
    case 'c': engine.setPalette(p.palette + 1); break;
    case 'b': engine.toggleBlackout(); break;
    case 't':
      if (e.shiftKey) engine.setTestDense(!p.testDense);
      else engine.setTestSignal(!p.testSignal);
      break;
    case '[': engine.setRenderScale(p.renderScale - 0.25); break;
    case ']': engine.setRenderScale(p.renderScale + 0.25); break;
    default: return;
  }
  e.preventDefault();
});

// Acceso desde la consola para depurar e inyectar MIDI: engine.midi.handle(new Uint8Array([0x90, 60, 100]))
(window as unknown as { engine: Engine }).engine = engine;
