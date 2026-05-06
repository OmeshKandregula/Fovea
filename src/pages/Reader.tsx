import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useDrag } from '@use-gesture/react';
import { useStore, fontSizePx, fontFamilyClass } from '@/lib/store';
import { tokenize, chunkTokens, sentenceIndexes } from '@/lib/rsvp';
import { WordDisplay, useRsvpPlayer } from '@/components/rsvp/WordDisplay';
import { useWakeLock } from '@/hooks/use-pwa';
import { useAuth } from '@/hooks/use-auth';
import { cloud } from '@/lib/cloud';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Play, Pause, X, RotateCcw, ChevronLeft, ChevronRight, Maximize2, Minimize2, Volume2, VolumeX } from 'lucide-react';
import { useWordSpeaker, useSentenceSpeaker, cancelSpeech } from '@/hooks/use-tts';
import { useAmbient } from '@/lib/ambient';
import { SessionEndCard } from '@/components/SessionEndCard';
import { supabase } from '@/integrations/supabase/client';

export default function Reader() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const doc = useStore(s => s.documents.find(d => d.id === id));
  const settings = useStore(s => s.settings);
  const setSettings = useStore(s => s.setSettings);
  const updatePosition = useStore(s => s.updatePosition);
  const recordSession = useStore(s => s.recordSession);

  const [hyperfocus, setHyperfocus] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const sessionStart = useRef(Date.now());
  const startIndexRef = useRef(doc?.position ?? 0);

  const tokens = useMemo(() => {
    if (!doc) return [];
    return chunkTokens(tokenize(doc.text), settings.chunkSize);
  }, [doc, settings.chunkSize]);

  const player = useRsvpPlayer({
    tokens,
    initialIndex: Math.min(doc?.position ?? 0, Math.max(0, tokens.length - 1)),
    wpm: settings.wpm,
    speedRamp: settings.speedRamp,
  });

  // persist position throttled — local + cloud
  useEffect(() => {
    if (!doc) return;
    const t = window.setTimeout(() => {
      updatePosition(doc.id, player.index);
      cloud.updatePosition(doc.id, player.index).catch(() => {});
    }, 600);
    return () => window.clearTimeout(t);
  }, [player.index, doc, updatePosition]);

  // record session on unmount — local + cloud
  useEffect(() => () => {
    if (!doc) return;
    const wordsRead = Math.max(0, player.index - startIndexRef.current) * settings.chunkSize;
    if (wordsRead > 5) {
      const sess = {
        documentId: doc.id,
        startedAt: sessionStart.current,
        endedAt: Date.now(),
        wordsRead,
        wpm: settings.wpm,
      };
      recordSession(sess);
      if (user) cloud.recordSession(user.id, sess).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rewind10s = useCallback(() => {
    const wordsToRewind = Math.round((settings.wpm / 60) * 10 / settings.chunkSize);
    player.seek(player.index - wordsToRewind);
  }, [player, settings.wpm, settings.chunkSize]);

  const sentBoundaries = useMemo(() => sentenceIndexes(tokens), [tokens]);
  const jumpSentence = useCallback((dir: 1 | -1) => {
    const cur = player.index;
    if (dir === 1) {
      const next = sentBoundaries.find(i => i > cur);
      if (next != null) player.seek(next + 1);
    } else {
      const prev = [...sentBoundaries].reverse().find(i => i < cur - 1);
      player.seek(prev != null ? prev + 1 : 0);
    }
  }, [player, sentBoundaries]);

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') { e.preventDefault(); player.toggle(); }
      else if (e.code === 'Escape') navigate(-1);
      else if (e.code === 'KeyR') rewind10s();
      else if (e.code === 'KeyF') setHyperfocus(h => !h);
      else if (e.code === 'ArrowUp') { e.preventDefault(); setSettings({ wpm: Math.min(1200, Math.round(settings.wpm * 1.1)) }); }
      else if (e.code === 'ArrowDown') { e.preventDefault(); setSettings({ wpm: Math.max(100, Math.round(settings.wpm * 0.9)) }); }
      else if (e.code === 'ArrowLeft' && !player.playing) player.step(-1);
      else if (e.code === 'ArrowRight' && !player.playing) player.step(1);
      else if (e.code === 'BracketRight') jumpSentence(1);
      else if (e.code === 'BracketLeft') jumpSentence(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [player, navigate, rewind10s, setSettings, settings.wpm, jumpSentence]);

  // auto-hide controls
  useEffect(() => {
    if (!player.playing) { setShowControls(true); return; }
    const t = window.setTimeout(() => setShowControls(false), 1800);
    return () => window.clearTimeout(t);
  }, [player.playing, player.index]);

  // Wake lock during active reading
  useWakeLock(player.playing);

  // Ambient sound (auto-ducked under voiceover)
  useAmbient(settings.ambient, settings.ambientVolume, settings.voiceover && player.playing);

  // Cached AI artifacts
  const [aiCache, setAiCache] = useState<{ summary?: string; quiz?: any }>({});
  useEffect(() => {
    if (!doc) return;
    supabase.from('documents').select('summary, quiz').eq('id', doc.id).maybeSingle()
      .then(({ data }) => data && setAiCache({ summary: (data as any).summary ?? undefined, quiz: (data as any).quiz ?? undefined }));
  }, [doc?.id]);

  // ---- TTS voiceover ----
  const ttsOpts = {
    voiceURI: settings.voiceURI,
    pitch: settings.voicePitch,
    volume: settings.voiceVolume,
    rateBoost: settings.voiceRateBoost,
    mode: settings.voiceMode,
  };
  const speakWord = useWordSpeaker(ttsOpts, settings.wpm);
  const speakSentence = useSentenceSpeaker(ttsOpts, settings.wpm);
  const lastSentenceStart = useRef(-1);

  // word mode: speak each word as it shows
  useEffect(() => {
    if (!settings.voiceover || !player.playing || settings.voiceMode !== 'word') return;
    if (player.token) speakWord(player.token.word);
  }, [player.index, player.playing, settings.voiceover, settings.voiceMode, player.token, speakWord]);

  // sentence mode: when crossing into a new sentence, speak the whole sentence
  useEffect(() => {
    if (!settings.voiceover || !player.playing || settings.voiceMode !== 'sentence') return;
    // find sentence start <= player.index
    const start = (() => {
      let s = 0;
      for (const i of sentBoundaries) { if (i < player.index) s = i + 1; else break; }
      return s;
    })();
    if (start === lastSentenceStart.current) return;
    lastSentenceStart.current = start;
    const end = sentBoundaries.find(i => i >= player.index) ?? tokens.length - 1;
    const sentence = tokens.slice(start, end + 1).map(t => t.word).join(' ');
    if (sentence.trim()) speakSentence(sentence);
  }, [player.index, player.playing, settings.voiceover, settings.voiceMode, sentBoundaries, tokens, speakSentence]);

  // stop speech on pause / unmount / toggle off
  useEffect(() => {
    if (!player.playing || !settings.voiceover) cancelSpeech();
  }, [player.playing, settings.voiceover]);
  useEffect(() => () => cancelSpeech(), []);

  // Touch gestures
  const lastTapRef = useRef(0);
  const bind = useDrag(({ swipe: [sx, sy], tap, touches }) => {
    if (touches > 1) return; // ignore multi-touch
    if (tap) {
      const now = Date.now();
      if (now - lastTapRef.current < 280) {
        // double-tap = exit
        navigate(-1);
        lastTapRef.current = 0;
      } else {
        lastTapRef.current = now;
        player.toggle();
      }
      return;
    }
    if (sx === -1) rewind10s();
    else if (sx === 1) jumpSentence(1);
    else if (sy === -1) setSettings({ wpm: Math.min(1200, settings.wpm + 25) });
    else if (sy === 1) setSettings({ wpm: Math.max(100, settings.wpm - 25) });
  }, { filterTaps: true, swipe: { distance: 40, velocity: 0.2 } });

  if (!doc) {
    return <div className="min-h-screen grid place-items-center"><Button onClick={() => navigate('/library')}>Back to library</Button></div>;
  }

  const progress = (player.index / Math.max(1, tokens.length)) * 100;

  return (
    <div
      className={`min-h-screen flex flex-col bg-background safe-x ${hyperfocus ? 'fixed inset-0 z-50' : ''}`}
      onMouseMove={() => setShowControls(true)}>
      {/* Top bar */}
      <header className={`px-6 py-4 safe-top flex items-center justify-between transition-opacity duration-300 ${showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
        <Button variant="ghost" size="sm" onClick={() => navigate(-1)}><X className="w-4 h-4 mr-1" /> Exit</Button>
        <div className="text-sm text-muted-foreground truncate max-w-md">{doc.title}</div>
        <Button variant="ghost" size="sm" onClick={() => setHyperfocus(h => !h)}>
          {hyperfocus ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </Button>
      </header>

      {/* Word display - touch gesture surface */}
      <div {...bind()} className="flex-1 flex flex-col items-center justify-center px-6 reader-touch">
        <div className="w-full max-w-3xl">
          <WordDisplay token={player.token} fontSizeClass={fontSizePx(settings.fontSize)} fontFamilyClass={fontFamilyClass(settings.fontFamily)} />
          {player.showBreak && <div className="mx-auto mt-12 h-px w-32 bg-primary/40" />}
        </div>

        {!player.playing && player.index === 0 && (
          <div className="mt-12 text-center space-y-4">
            <p className="text-muted-foreground">Press <kbd className="px-2 py-0.5 rounded bg-secondary text-xs">Space</kbd> to start</p>
            <Button size="lg" onClick={player.play} className="rounded-full px-8 animate-pulse-glow">
              <Play className="w-5 h-5 mr-2" /> Start reading
            </Button>
          </div>
        )}

        {player.index >= tokens.length && (
          <div className="mt-12 w-full">
            <SessionEndCard
              documentId={doc.id}
              text={doc.text}
              cachedSummary={aiCache.summary}
              cachedQuiz={aiCache.quiz}
              onRestart={() => player.seek(0)}
              onExit={() => navigate('/')}
            />
          </div>
        )}
      </div>

      {/* Bottom controls */}
      <footer className={`px-6 py-6 safe-bottom transition-opacity duration-300 ${showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
        <div className="max-w-3xl mx-auto space-y-4">
          <div className="h-1 bg-secondary rounded-full overflow-hidden">
            <div className="h-full bg-gradient-primary transition-all" style={{ width: `${progress}%` }} />
          </div>

          <div className="flex items-center justify-center gap-2">
            <Button variant="ghost" size="icon" onClick={() => jumpSentence(-1)} title="Prev sentence ([)"><ChevronLeft /></Button>
            <Button variant="outline" onClick={rewind10s} title="Rewind 10s (R)" className="rounded-full gap-2">
              <RotateCcw className="w-4 h-4" /> Rewind 10s
            </Button>
            <Button size="lg" onClick={player.toggle} className="rounded-full w-14 h-14 p-0 shadow-glow">
              {player.playing ? <Pause className="w-6 h-6" /> : <Play className="w-6 h-6 ml-0.5" />}
            </Button>
            <Button variant="outline" onClick={() => setSettings({ chunkSize: settings.chunkSize === 1 ? 2 : settings.chunkSize === 2 ? 3 : 1 })} className="rounded-full">
              {settings.chunkSize}× chunk
            </Button>
            <Button
              variant={settings.voiceover ? 'default' : 'ghost'}
              size="icon"
              onClick={() => setSettings({ voiceover: !settings.voiceover })}
              title="Voiceover">
              {settings.voiceover ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </Button>
            <Button variant="ghost" size="icon" onClick={() => jumpSentence(1)} title="Next sentence (])"><ChevronRight /></Button>
          </div>

          <div className="flex items-center gap-4">
            <span className="text-xs text-muted-foreground w-12">100</span>
            <Slider value={[settings.wpm]} min={100} max={1200} step={10}
              onValueChange={([v]) => setSettings({ wpm: v })} className="flex-1" />
            <span className="text-xs text-muted-foreground w-16 tabular-nums">{settings.wpm} WPM</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
