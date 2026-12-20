/**
 * Señal de prueba sintética: bombo a 120 BPM y hi-hat en los contratiempos.
 * Va solo al analizador (no suena por los parlantes) para no interferir en vivo.
 */
export class TestSignal {
  private readonly ctx: AudioContext;
  private readonly out: GainNode;
  private readonly noise: AudioBuffer;
  private readonly bed: GainNode;
  private bedSource: AudioBufferSourceNode | null = null;
  private dense = false;
  private timer: number | null = null;
  private nextTime = 0;
  private step = 0;
  private readonly stepSec = 0.25; // corcheas a 120 BPM

  constructor(ctx: AudioContext, destination: AudioNode) {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.out.connect(destination);
    this.bed = ctx.createGain();
    this.bed.gain.value = 0;
    this.bed.connect(this.out);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 1, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  get running(): boolean {
    return this.timer !== null;
  }

  /** Modo denso: una cama de ruido continuo encima del ritmo, como una mezcla cargada. */
  setDense(on: boolean): void {
    this.dense = on;
    this.bed.gain.setTargetAtTime(on && this.running ? 0.35 : 0, this.ctx.currentTime, 0.3);
  }

  start(): void {
    if (this.timer !== null) return;
    if (!this.bedSource) {
      this.bedSource = this.ctx.createBufferSource();
      this.bedSource.buffer = this.noise;
      this.bedSource.loop = true;
      this.bedSource.connect(this.bed);
      this.bedSource.start();
    }
    this.nextTime = this.ctx.currentTime + 0.05;
    this.step = 0;
    // Programación con anticipación: robusta aunque el hilo principal se trabe.
    this.timer = window.setInterval(() => this.schedule(), 50);
    this.schedule();
    this.setDense(this.dense);
  }

  stop(): void {
    if (this.timer === null) return;
    clearInterval(this.timer);
    this.timer = null;
    this.bed.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
  }

  private schedule(): void {
    while (this.nextTime < this.ctx.currentTime + 0.15) {
      if (this.step % 2 === 0) this.kick(this.nextTime);
      else this.hat(this.nextTime);
      if (this.step % 4 === 3) this.hat(this.nextTime + this.stepSec / 2);
      this.nextTime += this.stepSec;
      this.step++;
    }
  }

  private kick(at: number): void {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.frequency.setValueAtTime(140, at);
    osc.frequency.exponentialRampToValueAtTime(45, at + 0.12);
    gain.gain.setValueAtTime(1, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.3);
    osc.connect(gain).connect(this.out);
    osc.start(at);
    osc.stop(at + 0.31);
  }

  private hat(at: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 6000;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.4, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.06);
    src.connect(hp).connect(gain).connect(this.out);
    src.start(at, Math.random() * 0.8);
    src.stop(at + 0.07);
  }
}
