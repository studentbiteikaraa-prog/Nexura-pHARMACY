export type SoundEffectName =
  | 'click'
  | 'navigate'
  | 'success'
  | 'delete'
  | 'clear'
  | 'print'
  | 'checkout'
  | 'scan'
  | 'error'
  | 'modal';

class SoundManager {
  private ctx: AudioContext | null = null;
  private lastPlayedAt = 0;

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    ctx: AudioContext,
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    volume: number,
    delaySec = 0,
    type: OscillatorType = 'sine',
  ) {
    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, start);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), start + durationSec);
    }
    const safeVol = Math.max(0.001, Math.min(0.35, volume * 0.25));
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(safeVol, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.01);
  }

  play(effect: SoundEffectName, volume = 0.35): void {
    const now = performance.now();
    // Prevent overlapping/spamming sounds within 45ms
    if (now - this.lastPlayedAt < 45) return;
    this.lastPlayedAt = now;

    const ctx = this.getContext();
    if (!ctx || volume <= 0) return;

    try {
      switch (effect) {
        case 'click':
          this.tone(ctx, 640, 480, 0.03, volume, 0, 'triangle');
          break;
        case 'navigate':
          this.tone(ctx, 520, 680, 0.04, volume, 0, 'sine');
          break;
        case 'success':
          this.tone(ctx, 523.25, 523.25, 0.07, volume, 0, 'sine');
          this.tone(ctx, 659.25, 659.25, 0.1, volume, 0.06, 'sine');
          break;
        case 'delete':
          this.tone(ctx, 260, 170, 0.09, volume, 0, 'triangle');
          break;
        case 'clear':
          this.tone(ctx, 420, 280, 0.06, volume, 0, 'sine');
          break;
        case 'print':
          this.tone(ctx, 760, 760, 0.035, volume, 0, 'triangle');
          this.tone(ctx, 920, 920, 0.045, volume, 0.05, 'triangle');
          break;
        case 'checkout':
          this.tone(ctx, 523.25, 523.25, 0.06, volume, 0, 'sine');
          this.tone(ctx, 659.25, 659.25, 0.06, volume, 0.055, 'sine');
          this.tone(ctx, 783.99, 783.99, 0.11, volume, 0.11, 'sine');
          break;
        case 'scan':
          this.tone(ctx, 1046.5, 1046.5, 0.045, volume, 0, 'sine');
          break;
        case 'error':
          this.tone(ctx, 230, 180, 0.1, volume, 0, 'sawtooth');
          break;
        case 'modal':
          this.tone(ctx, 460, 580, 0.04, volume, 0, 'sine');
          break;
      }
    } catch {
      // Gracefully ignore browser audio restriction errors
    }
  }
}

export const soundManager = new SoundManager();
