// Web Speech API voiceover synced to RSVP. Free, no API key.
import { useEffect, useRef, useState, useCallback } from 'react';

export interface TtsOptions {
  voiceURI?: string;
  pitch: number;     // 0.5 - 2
  volume: number;    // 0 - 1
  rateBoost: number; // -0.3 .. +0.3 manual nudge
  mode: 'word' | 'sentence';
}

const synth: SpeechSynthesis | null =
  typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;

/** True when the browser exposes the Web Speech synthesis API. */
export const ttsSupported = !!synth && typeof window !== 'undefined' && 'SpeechSynthesisUtterance' in window;

export function useVoices() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    if (!synth) return;
    const load = () => setVoices(synth.getVoices());
    load();
    synth.addEventListener?.('voiceschanged', load);
    return () => synth.removeEventListener?.('voiceschanged', load);
  }, []);
  return voices;
}

/** Map reading WPM to a speech rate. Browser baseline rate=1 is roughly 180 wpm. */
export function speechRate(wpm: number, rateBoost: number): number {
  return Math.max(0.5, Math.min(3, (wpm / 180) * (1 + rateBoost)));
}

/** Rough duration of speaking `words` words at the given settings, in ms. */
export function estimateSpeechMs(words: number, wpm: number, rateBoost: number): number {
  const spokenWpm = 180 * speechRate(wpm, rateBoost);
  return (Math.max(1, words) * 60000) / spokenWpm;
}

function applyOpts(u: SpeechSynthesisUtterance, opts: TtsOptions, wpm: number) {
  u.pitch = opts.pitch;
  u.volume = opts.volume;
  u.rate = speechRate(wpm, opts.rateBoost);
  if (opts.voiceURI && synth) {
    const v = synth.getVoices().find(v => v.voiceURI === opts.voiceURI);
    if (v) u.voice = v;
  }
}

/** Speak a single word (used in word mode, fired per RSVP tick). */
export function useWordSpeaker(opts: TtsOptions, wpm: number) {
  // Keyed on the token index, not the text, so repeated words ("very very")
  // are still spoken.
  const lastKeyRef = useRef<number | null>(null);
  const speak = useCallback((word: string, key: number) => {
    if (!synth || !word || key === lastKeyRef.current) return;
    lastKeyRef.current = key;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(word);
    applyOpts(u, opts, wpm);
    synth.speak(u);
  }, [opts, wpm]);
  const reset = useCallback(() => { lastKeyRef.current = null; }, []);
  return { speak, reset };
}

/**
 * Speak a full sentence; fires onBoundary per word (char index inside the
 * sentence) and onEnd exactly once when it finishes.
 *
 * Some engines (iOS Safari, Chrome on long utterances, some voices) never fire
 * `end` / `boundary`, or reject speech that isn't started from a gesture. A
 * fallback timer (~1.5x the estimated duration) guarantees onEnd still fires so
 * reading keeps advancing. Returns a cancel function.
 */
export function useSentenceSpeaker(opts: TtsOptions, wpm: number) {
  const speak = useCallback((
    sentence: string,
    onBoundary?: (charIndex: number) => void,
    onEnd?: () => void,
    wordCount?: number,
  ) => {
    // Callers fall back to timer-driven reading when speech is unsupported.
    if (!synth || !sentence) return () => {};
    synth.cancel();
    let done = false;
    let timer: number | null = null;
    const estimate = estimateSpeechMs(wordCount ?? sentence.split(/\s+/).length, wpm, opts.rateBoost);
    const startedAt = Date.now();
    const finish = () => {
      if (done) return;
      done = true;
      if (timer) window.clearTimeout(timer);
      onEnd?.();
    };
    const arm = (ms: number) => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(finish, Math.max(0, ms));
    };

    const u = new SpeechSynthesisUtterance(sentence);
    applyOpts(u, opts, wpm);
    u.onboundary = (e) => {
      if (done) return;
      if (!e.name || e.name === 'word') onBoundary?.(e.charIndex);
    };
    u.onend = finish;
    u.onerror = (e) => {
      if (done) return;
      // 'interrupted' / 'canceled' come from our own cancel(): stay silent.
      if (e.error === 'interrupted' || e.error === 'canceled') { done = true; if (timer) window.clearTimeout(timer); return; }
      // Any other failure (not-allowed on iOS, synthesis-failed…): keep reading
      // silently at the estimated pace rather than skipping ahead instantly.
      arm(startedAt + estimate - Date.now());
    };
    arm(estimate * 1.5 + 1000);
    synth.speak(u);
    // Some engines start paused after a cancel(); nudge them.
    try { synth.resume(); } catch { /* ignore */ }
    return () => {
      done = true;
      if (timer) window.clearTimeout(timer);
      synth.cancel();
    };
  }, [opts, wpm]);
  return speak;
}

export function cancelSpeech() {
  synth?.cancel();
}
