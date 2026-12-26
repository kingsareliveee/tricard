/**
 * Lightweight Web Audio synthesizer for live energized buzzers/piezo elements.
 * Plays smoothly whenever a buzzer has |V| > 2.0 V and stops instantly when de-energized or muted.
 */
import { CircuitComponent, SimSnapshot } from '../types/circuit';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private oscs = new Map<string, { osc: OscillatorNode; gain: GainNode }>();
  private enabled = true;

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setEnabled(on: boolean) {
    this.enabled = on;
    if (!on) this.stopAll();
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public sync(components: CircuitComponent[], snap: SimSnapshot | null, running: boolean) {
    if (!this.enabled || !running || !snap) {
      this.stopAll();
      return;
    }

    const activeIds = new Set<string>();
    const soundTypes = new Set(['buzzer', 'buzzer_pass', 'speaker_8ohm', 'siren_alarm']);
    for (const c of components) {
      if (!soundTypes.has(c.type)) continue;
      const r = snap.components[c.id];
      const vd = Math.abs(r?.voltageDrop ?? 0);
      if (r?.active && vd > 2.0) {
        activeIds.add(c.id);
        const freq = Math.max(120, Math.min(5000, Number(c.props.frequency ?? 880)));
        const vol = Math.min(0.12, (vd / 9) * 0.1);
        const ctx = this.ensureContext();
        if (!ctx) continue;

        let entry = this.oscs.get(c.id);
        if (!entry) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(freq, ctx.currentTime);
          gain.gain.setValueAtTime(0, ctx.currentTime);
          gain.gain.linearRampToValueAtTime(vol, ctx.currentTime + 0.015);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          entry = { osc, gain };
          this.oscs.set(c.id, entry);
        } else {
          entry.osc.frequency.setTargetAtTime(freq, ctx.currentTime, 0.01);
          entry.gain.gain.setTargetAtTime(vol, ctx.currentTime, 0.015);
        }
      }
    }

    for (const [id, entry] of this.oscs.entries()) {
      if (!activeIds.has(id)) {
        try {
          const t = this.ctx?.currentTime ?? 0;
          entry.gain.gain.setTargetAtTime(0, t, 0.01);
          entry.osc.stop(t + 0.05);
        } catch {
          // ignore
        }
        this.oscs.delete(id);
      }
    }
  }

  public stopAll() {
    for (const entry of this.oscs.values()) {
      try {
        entry.osc.stop();
        entry.osc.disconnect();
        entry.gain.disconnect();
      } catch {
        // ignore
      }
    }
    this.oscs.clear();
  }
}

export const soundEngine = new SoundEngine();
