// Ambient soundscapes generated with Web Audio. Zero network cost, no audio assets.
// Sounds: 'brown' noise (deep rain-like), 'pink' noise (hiss), 'rain' (filtered burst), 'cafe' (modulated brown).

import { useEffect, useRef } from 'react';

export type Soundscape = 'off' | 'brown' | 'pink' | 'rain' | 'cafe';

class AmbientPlayer {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  source: AudioBufferSourceNode | null = null;
  current: Soundscape = 'off';

  private buildBuffer(type: Soundscape): AudioBuffer {
    const ctx = this.ctx!;
    const seconds = 4;
    const sr = ctx.sampleRate;
    const buf = ctx.createBuffer(2, seconds * sr, sr);
    for (let ch = 0; ch < 2; ch++) {
      const data = buf.getChannelData(ch);
      let lastOut = 0, b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < data.length; i++) {
        const white = Math.random() * 2 - 1;
        if (type === 'pink') {
          b0 = 0.99765 * b0 + white * 0.099046;
          b1 = 0.96300 * b1 + white * 0.2965164;
          b2 = 0.57000 * b2 + white * 1.0526913;
          data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.11;
        } else if (type === 'brown' || type === 'cafe' || type === 'rain') {
          lastOut = (lastOut + 0.02 * white) / 1.02;
          data[i] = lastOut * 3.5;
        } else data[i] = 0;
      }
      // Rain: add bright crackles on top
      if (type === 'rain') {
        for (let i = 0; i < data.length; i += Math.floor(sr / 80)) {
          const burst = Math.floor(Math.random() * sr / 50);
          for (let j = 0; j < burst && i + j < data.length; j++) {
            data[i + j] += (Math.random() * 2 - 1) * 0.15 * Math.exp(-j / (sr / 200));
          }
        }
      }
      // Cafe: low-rate modulation gives murmur feel
      if (type === 'cafe') {
        for (let i = 0; i < data.length; i++) {
          data[i] *= 0.7 + 0.3 * Math.sin((i / sr) * 2 * Math.PI * 0.5);
        }
      }
    }
    return buf;
  }

  /**
   * Resume a suspended AudioContext. Browsers (iOS Safari especially) create
   * contexts suspended unless they're made inside a user gesture, so this must
   * be called from a gesture handler (tap / key) and on play.
   */
  resume() {
    const ctx = this.ctx;
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') {
      ctx.resume().catch(() => { /* not allowed yet: retried on next gesture */ });
    }
  }

  start(type: Soundscape, volume: number) {
    if (type === 'off') { this.stop(); return; }
    if (!this.ctx) {
      const Ctor = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctor) return;
      this.ctx = new Ctor();
    }
    this.resume();
    if (this.source) { try { this.source.stop(); } catch { /* */ } this.source.disconnect(); }
    if (!this.master) {
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
    }
    this.master.gain.value = volume;
    const src = this.ctx.createBufferSource();
    src.buffer = this.buildBuffer(type);
    src.loop = true;
    src.connect(this.master);
    src.start();
    this.source = src;
    this.current = type;
  }
  setVolume(v: number) { if (this.master) this.master.gain.value = v; }
  stop() {
    if (this.source) { try { this.source.stop(); } catch { /* */ } this.source.disconnect(); this.source = null; }
    this.current = 'off';
  }
}

export const ambient = new AmbientPlayer();

/** Call from a user-gesture handler to unlock audio on iOS / autoplay-restricted browsers. */
export function unlockAmbientAudio() {
  ambient.resume();
}

/**
 * React hook: keep ambient sound in sync with settings + duck under voiceover.
 * `playing` resumes the AudioContext on every play transition.
 */
export function useAmbient(scape: Soundscape, baseVolume: number, voiceoverActive: boolean, playing = false) {
  const startedRef = useRef<Soundscape>('off');
  useEffect(() => {
    const effectiveVol = voiceoverActive ? baseVolume * 0.2 : baseVolume;
    if (scape === 'off') { ambient.stop(); startedRef.current = 'off'; return; }
    if (startedRef.current !== scape) {
      ambient.start(scape, effectiveVol);
      startedRef.current = scape;
    } else {
      ambient.setVolume(effectiveVol);
    }
  }, [scape, baseVolume, voiceoverActive]);
  useEffect(() => {
    if (playing && scape !== 'off') ambient.resume();
  }, [playing, scape]);
  useEffect(() => () => ambient.stop(), []);
}
