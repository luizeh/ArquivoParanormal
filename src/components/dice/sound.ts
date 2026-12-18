import type { Impact } from "@/lib/dice/roll";
import type { DiceStyle } from "./styles";

/**
 * Sons de impacto sintetizados com Web Audio (sem arquivos): ruído filtrado curto para o feltro
 * e a madeira, e um "clique" tonal entre dados que muda com o material (resina, metal, vidro).
 */
export class DiceSound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private recent: number[] = [];
  enabled = true;

  /** Precisa ser chamado num gesto do usuário (clique), por regra dos navegadores. */
  unlock() {
    if (!this.enabled) return;
    if (!this.ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.55;
      this.master.connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 0.12);
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  play(impact: Impact, material: DiceStyle["sound"]) {
    const ctx = this.ctx;
    if (!this.enabled || !ctx || !this.master || !this.noise || ctx.state !== "running") return;
    const now = ctx.currentTime;
    // Limita vozes simultâneas: muitos dados não viram uma parede de ruído.
    this.recent = this.recent.filter((t) => now - t < 0.05);
    if (this.recent.length >= 6) return;
    this.recent.push(now);

    const s = impact.strength;
    const volume = 0.08 + 0.85 * s ** 1.6;
    const jitter = () => 0.9 + Math.random() * 0.2;

    const burst = (freq: number, q: number, decay: number, gain: number) => {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.playbackRate.value = jitter();
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = freq * jitter();
      filter.Q.value = q;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, now);
      env.gain.linearRampToValueAtTime(gain * volume, now + 0.002);
      env.gain.exponentialRampToValueAtTime(0.0001, now + decay);
      src.connect(filter).connect(env).connect(this.master!);
      src.start(now, Math.random() * 0.04, decay + 0.02);
    };
    const tone = (freq: number, decay: number, gain: number) => {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq * jitter();
      const env = ctx.createGain();
      env.gain.setValueAtTime(0, now);
      env.gain.linearRampToValueAtTime(gain * volume, now + 0.002);
      env.gain.exponentialRampToValueAtTime(0.0001, now + decay);
      osc.connect(env).connect(this.master!);
      osc.start(now);
      osc.stop(now + decay + 0.02);
    };

    if (impact.kind === "table") {
      // Feltro sobre madeira: batida abafada.
      burst(1100 + 900 * s, 0.9, 0.05 + 0.03 * s, 0.9);
      tone(150 + 60 * s, 0.05, 0.35);
    } else if (impact.kind === "wall") {
      burst(760, 2.2, 0.08, 0.8);
      tone(300, 0.07, 0.4);
    } else {
      burst(3600, 3, 0.03, 0.55);
      if (material === "metal") {
        tone(5200, 0.28, 0.18);
        tone(7900, 0.2, 0.1);
      } else if (material === "glass") {
        tone(4300, 0.13, 0.2);
        tone(6400, 0.09, 0.12);
      } else {
        tone(3100, 0.03, 0.25);
      }
    }
  }

  dispose() {
    void this.ctx?.close();
    this.ctx = null;
  }
}
