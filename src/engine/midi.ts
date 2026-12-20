import { parseMidi, type MidiMsg } from './midimap';

export type MidiStatus = 'off' | 'pidiendo' | 'ok' | 'sin soporte' | 'error';

/**
 * Entrada Web MIDI: escucha todas las entradas y se reconecta en caliente.
 * `handle()` es público para poder inyectar mensajes desde la consola o tests.
 */
export class MidiInput {
  status: MidiStatus = 'off';
  error = '';
  devices: string[] = [];
  /** Último mensaje recibido (para el monitor del panel). */
  last: MidiMsg | null = null;
  lastAt = 0;

  constructor(
    private readonly onMessage: (data: Uint8Array) => void,
    private readonly onChange: () => void,
  ) {}

  async start(): Promise<void> {
    if (this.status === 'ok' || this.status === 'pidiendo') return;
    if (!('requestMIDIAccess' in navigator)) {
      this.status = 'sin soporte';
      this.onChange();
      return;
    }
    this.status = 'pidiendo';
    this.onChange();
    try {
      const access = await navigator.requestMIDIAccess({ sysex: false });
      const attach = () => {
        this.devices = [];
        access.inputs.forEach((input) => {
          input.onmidimessage = (e) => {
            if (e.data) this.handle(e.data);
          };
          if (input.state === 'connected') this.devices.push(input.name ?? 'MIDI');
        });
        this.onChange();
      };
      access.onstatechange = attach;
      this.status = 'ok';
      attach();
    } catch (err) {
      this.status = 'error';
      this.error = err instanceof Error ? err.message : String(err);
      this.onChange();
    }
  }

  handle(data: Uint8Array): void {
    const msg = parseMidi(data);
    if (msg.type === 'other') return; // reloj, sysex, etc.
    this.last = msg;
    this.lastAt = performance.now();
    this.onMessage(data);
  }
}
