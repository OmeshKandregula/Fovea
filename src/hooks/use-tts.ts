// Web Speech API voiceover synced to RSVP. Free, no API key.
import { useEffect, useRef, useState, useCallback } from 'react';

export interface TtsOptions {
  voiceURI?: string;
  pitch: number;     // 0.5 - 2
  volume: number;    // 0 - 1
  rateBoost: number; // -0.2 .. +0.2 manual nudge
  mode: 'word' | 'sentence';
}

const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;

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

/** Speak a single word (used in word mode, fired per RSVP tick). */
export function useWordSpeaker(opts: TtsOptions, wpm: number) {
  const lastRef = useRef<string>('');
  const speak = useCallback((word: string) => {
    if (!synth || !word || word === lastRef.current) return;
    lastRef.current = word;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(word);
    u.pitch = opts.pitch;
    u.volume = opts.volume;
    // Map WPM to rate. Browser baseline rate=1 ≈ 180 wpm.
    u.rate = Math.max(0.5, Math.min(3, (wpm / 180) * (1 + opts.rateBoost)));
    if (opts.voiceURI) {
      const v = synth.getVoices().find(v => v.voiceURI === opts.voiceURI);
      if (v) u.voice = v;
    }
    synth.speak(u);
  }, [opts, wpm]);
  return speak;
}

/** Speak a full sentence; fires onBoundary callback per word index inside sentence. */
export function useSentenceSpeaker(opts: TtsOptions, wpm: number) {
  const speak = useCallback((sentence: string, onBoundary?: (charIndex: number) => void, onEnd?: () => void) => {
    if (!synth || !sentence) return () => {};
    synth.cancel();
    const u = new SpeechSynthesisUtterance(sentence);
    u.pitch = opts.pitch;
    u.volume = opts.volume;
    u.rate = Math.max(0.5, Math.min(3, (wpm / 180) * (1 + opts.rateBoost)));
    if (opts.voiceURI) {
      const v = synth.getVoices().find(v => v.voiceURI === opts.voiceURI);
      if (v) u.voice = v;
    }
    u.onboundary = (e) => {
      if (e.name === 'word') onBoundary?.(e.charIndex);
    };
    u.onend = () => onEnd?.();
    u.onerror = () => onEnd?.();
    synth.speak(u);
    return () => synth.cancel();
  }, [opts, wpm]);
  return speak;
}

export function cancelSpeech() {
  synth?.cancel();
}
