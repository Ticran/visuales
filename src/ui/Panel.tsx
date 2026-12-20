import type { ReactNode } from 'react';
import type { Engine } from '../engine/engine';
import { PALETTES } from '../engine/palettes';
import { Meters } from './Meters';
import { MidiSection } from './MidiSection';
import { useEngine } from './useEngine';

const MIC: Record<string, string> = {
  off: 'apagado',
  pidiendo: 'pidiendo permiso…',
  ok: 'escuchando',
  error: 'sin acceso — usa T (prueba)',
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2 border-t border-white/10 pt-2.5 first:border-t-0 first:pt-0">
      <h2 className="text-[10px] uppercase tracking-[0.18em] text-neutral-500">{title}</h2>
      {children}
    </section>
  );
}

function Toggle({ on, onClick, children, hint }: { on: boolean; onClick: () => void; children: ReactNode; hint?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={hint}
      aria-pressed={on}
      className={`border px-2 py-1 text-left ${on ? 'border-[var(--accent)] text-[var(--accent)]' : 'border-white/15 text-neutral-300 hover:border-white/40'}`}
    >
      {children}
    </button>
  );
}

function Slider(props: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; format: (v: number) => string }) {
  return (
    <label className="grid grid-cols-[5.5rem_1fr_3rem] items-center gap-2">
      <span className="text-neutral-400">{props.label}</span>
      <input
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
        className="accent-[var(--accent)]"
      />
      <span className="text-right tabular-nums">{props.format(props.value)}</span>
    </label>
  );
}

export function Panel({ engine }: { engine: Engine }) {
  const p = useEngine(engine);

  return (
    <div className="pointer-events-auto absolute bottom-3 left-3 max-h-[calc(100vh-1.5rem)] w-[23rem] space-y-2.5 overflow-y-auto border border-white/15 bg-black/80 p-3 font-mono text-xs text-neutral-200">
      <Section title="Escenas">
        <div className="flex gap-1.5">
          {engine.sceneNames.map((name, i) => (
            <Toggle key={name} on={p.scene === i} onClick={() => engine.setScene(i)}>
              <span className="text-neutral-500">{i + 1}</span> {name}
            </Toggle>
          ))}
        </div>
      </Section>

      <Section title="Ajustes">
        <Slider
          label="sensibilidad"
          value={Math.log2(p.sensitivity)}
          min={-2}
          max={2}
          step={0.05}
          onChange={(v) => engine.setSensitivity(2 ** v)}
          format={() => `×${p.sensitivity.toFixed(2)}`}
        />
        <Slider
          label="resolución"
          value={p.renderScale}
          min={0.25}
          max={1}
          step={0.25}
          onChange={(v) => engine.setRenderScale(v)}
          format={(v) => `${Math.round(v * 100)}%`}
        />
        <div className="flex flex-wrap gap-1.5">
          {PALETTES.map((pal, i) => (
            <button
              key={pal.name}
              type="button"
              title={pal.name}
              aria-label={`Paleta ${pal.name}`}
              aria-pressed={p.palette === i}
              onClick={() => engine.setPalette(i)}
              className={`size-6 border ${p.palette === i ? 'border-white' : 'border-white/15 hover:border-white/50'}`}
              style={{ background: pal.accent }}
            />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <Toggle on={p.blackout} onClick={() => engine.toggleBlackout()}>blackout <span className="text-neutral-500">B</span></Toggle>
          <Toggle on={p.testSignal} onClick={() => engine.setTestSignal(!p.testSignal)}>señal de prueba <span className="text-neutral-500">T</span></Toggle>
          <Toggle on={p.testDense} onClick={() => engine.setTestDense(!p.testDense)} hint="Agrega ruido continuo a la señal de prueba, como una mezcla densa">
            prueba densa <span className="text-neutral-500">⇧T</span>
          </Toggle>
          <Toggle on={p.noteColor} onClick={() => engine.setNoteColor(!p.noteColor)} hint="El acento toma el color de las notas MIDI que suenan">
            color por nota
          </Toggle>
          <Toggle on={p.noteBeats} onClick={() => engine.setNoteBeats(!p.noteBeats)} hint="Los ataques MIDI disparan golpes (un acorde = un golpe)">
            golpes por nota
          </Toggle>
        </div>
      </Section>

      <Section title={`Audio · micrófono ${MIC[engine.audio.micStatus] ?? engine.audio.micStatus}`}>
        <Meters engine={engine} />
      </Section>

      <Section title="MIDI">
        <MidiSection engine={engine} />
      </Section>

      <p className="border-t border-white/10 pt-2 leading-relaxed text-neutral-500">
        1-9 escena · F pantalla completa · H panel · +/- sensibilidad · C paleta · B blackout · T prueba · ⇧T densa · [ ] resolución
      </p>
    </div>
  );
}
