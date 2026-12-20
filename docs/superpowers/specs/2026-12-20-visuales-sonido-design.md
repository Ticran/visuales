# Visuales que reaccionan al sonido — plan

## Contexto
El repo `visuales` está vacío (solo README). Se quieren visuales para **proyectar en vivo**: fiestas, sets o conciertos. Deben ir a pantalla completa, con poca latencia y controlarse con el teclado.
- **Entrada de audio:** el micrófono por ahora. Más adelante, un teclado **MIDI** por cable: las notas y la velocidad disparan o modulan los visuales.
- **Estilo:** geométrico y minimal. Formas, líneas y anillos que laten con el sonido, sobre fondo negro.
- **Hardware:** la GPU es una Radeon HD 7480D integrada y antigua, así que se descartan el 3D y los shaders pesados.
- **Enfoque elegido:** una página web en Chrome con **Vite + TypeScript** y Canvas 2D. Usa Web Audio para el micrófono y Web MIDI para la fase 2. El **motor visual va en TS puro**, sin framework. **React + Tailwind** llegan en la fase 2, solo como panel de control encima del motor: lee y escribe `engine.params` y nunca participa del bucle de dibujo.
- **Descartados:** React en el render. Pasaría el audio por el estado y volvería a renderizar 60 veces por segundo, y no aporta nada al dibujo en canvas. JS sin build obligaría a migrar al sumar React. p5.js añade peso. Python nativo da más fricción.

**No-objetivos (fase 1):** exportar video, grabación, 3D, controles en pantalla elaborados y uso en móviles.
**Anti-objetivo:** cualquier bajón de fluidez o retraso visible respecto al golpe en plena proyección.

## Estructura
```
package.json / tsconfig.json / vite.config.ts   Vite (vanilla-ts), devDeps: vite, typescript, vitest
index.html                     canvas a pantalla completa + overlay "clic para empezar" (Web Audio exige un gesto del usuario)
src/main.ts                    crea el Engine y conecta teclado + HUD
src/engine/engine.ts           clase Engine: bucle rAF, resize con DPR limitado, escena activa, params (sensibilidad, paleta, blackout…)
src/engine/types.ts            Features, Scene, Params
src/engine/audio.ts            micrófono → AnalyserNode → Features por frame
src/engine/features.ts         funciones puras: energía por banda, auto-gain, detector de golpes
src/engine/testsignal.ts       señal sintética (bombo + hi-hat con osciladores) para probar sin micrófono
src/engine/hud.ts              HUD mínimo en el DOM (FPS, niveles); lo reemplaza el panel React en la fase 2
src/scenes/anillos.ts          anillos concéntricos: el radio sigue al bajo y cada golpe emite un anillo nuevo
src/scenes/rejilla.ts          rejilla de líneas que se deforma con los medios y parpadea con los agudos
src/scenes/poligono.ts         polígono que gira: lados según la energía, escala por golpe, estela por desvanecimiento
src/engine/features.test.ts    vitest
docs/superpowers/specs/2026-12-20-visuales-sonido-design.md   este diseño, como spec del repo
# fase 2: src/engine/midi.ts, src/ui/ (React + Tailwind, panel que lee y escribe engine.params)
```

## Audio (`audio.ts` + `features.ts`)
- `getUserMedia({audio:{echoCancellation:false, noiseSuppression:false, autoGainControl:false}})`: quita el procesamiento de voz, que aplasta los golpes. Después, `AnalyserNode` con `fftSize 1024` y `smoothingTimeConstant ~0.5`.
- Bandas: **bajo** 20–150 Hz, **medio** 150–2000 Hz, **agudo** 2–10 kHz. Cada una se normaliza a 0..1 con un **auto-gain**: un máximo móvil que decae despacio, porque el micrófono de sala varía mucho de un lugar a otro.
- **Golpe:** la energía del bajo supera el promedio reciente × umbral (≈1.4), con un enfriamiento de ~120 ms. Se expone como `beat` (booleano del frame) y `beatPulse` (sube a 1 y decae suave).
- Interfaz de cada frame, la misma que usará MIDI: `{level, bass, mid, high, beat, beatPulse, spectrum, waveform}`.
- Las funciones puras van en `features.ts` para poder probarlas con vitest sin navegador.

## Escenas
- Interfaz: `{ name, init(ctx,w,h), resize(w,h), draw(ctx, f, t, dt) }`, con `f` como las features del frame.
- Paleta: fondo negro, trazos blancos y **un color de acento**. La tecla C rota entre 4–5 paletas.
- Rendimiento: la resolución interna es ajustable con `[`/`]` y el DPR se limita a 1 por defecto. El contador de FPS va en el HUD.

## Controles en vivo (teclado)
`1-9` cambia de escena (con fundido corto) · `F` pantalla completa · `H` muestra u oculta el HUD (FPS, niveles, sensibilidad) · `+`/`-` sensibilidad · `C` paleta · `B` blackout · `T` señal de prueba · `[`/`]` resolución.

## Fase 2: MIDI (después, no en esta iteración)
`midi.ts` usa `navigator.requestMIDIAccess()`. Con noteOn, la velocidad se convierte en un pulso tipo `beat`; la altura de la nota cambia el color o el número de lados; los knobs CC controlan la sensibilidad y la escena. Todo entra por el mismo objeto `f`, así que las escenas no cambian. Se suma el panel React + Tailwind (`src/ui/`) con selector de escenas, sliders y mapeo MIDI; se oculta al proyectar.

## Pasos
1. Escribir la spec en `docs/superpowers/specs/…` (sin commit, según tu CLAUDE.md).
2. Scaffold de Vite vanilla-ts y `npm install` (vite, typescript, vitest).
3. `features.ts` + tests (TDD): bandas, auto-gain y detector de golpes.
4. `audio.ts` + `testsignal.ts`.
5. `engine.ts` + `main.ts` + `hud.ts`: bucle, teclado, HUD y overlay de inicio.
6. Tres escenas: anillos, rejilla y polígono.
7. Probar en Chrome y ajustar umbrales.
Sin commits ni ramas, salvo que lo pidas.

## Verificación
- `npx vitest run` → pasan los tests de features. `npx tsc --noEmit` → sin errores.
- `npm run dev`, y abrir `http://localhost:5173` en Chrome (localhost cuenta como contexto seguro, así que el micrófono funciona).
- Con `T` (señal de prueba), comprobar en las tres escenas que cada bombo dispara un golpe visible y que el HUD muestra ~60 FPS en esta GPU.
- Con micrófono real: aplaudir o poner música y comprobar la reacción y el auto-gain (que no se sature ni quede muerto).
- Verificación con Chrome automatizado (claude-in-chrome): cargar la página, activar `T`, leer la consola y tomar capturas de cada escena.
