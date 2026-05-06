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
import { Play, Pause, X, RotateCcw, ChevronLeft, ChevronRight, Maximize2, Minimize2, Volume2, VolumeX, MoreHorizontal, SkipForward, Repeat, AlignLeft } from 'lucide-react';
import { ChapterScrubber } from '@/components/ChapterScrubber';
import { BookScrubber } from '@/components/BookScrubber';
import { LyricsView } from '@/components/LyricsView';
import { useWordSpeaker, useSentenceSpeaker, cancelSpeech } from '@/hooks/use-tts';
import { useAmbient } from '@/lib/ambient';
import { SessionEndCard } from '@/components/SessionEndCard';
import { supabase } from '@/integrations/supabase/client';
import { ReaderSettingsPanel } from '@/components/ReaderSettingsPanel';
import { ChapterDrawer, nextQueuedChapter } from '@/components/ChapterDrawer';
import { ChapterCompleteScreen, BookCompleteScreen } from '@/components/ChapterCompleteScreen';
import { chaptersCloud, chapterLabel, useChaptersStore, type Chapter } from '@/lib/chaptersCloud';
import { SyncQualityBadge } from '@/components/SyncQualityBadge';
import { JumpToWord } from '@/components/JumpToWord';
import { extractEpub } from '@/lib/epub';
import { ruleClean, countWords } from '@/lib/clean';
import { fromOffsets, isPoorChapterSplit, splitEqual } from '@/lib/chapters';
import { reanchorChapters } from '@/lib/chapterAnchor';
import { toast } from 'sonner';

const EMPTY_CHAPTERS: Chapter[] = [];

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
  const [showMore, setShowMore] = useState(false);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const sessionStart = useRef(Date.now());
  const startIndexRef = useRef(Math.floor((doc?.position ?? 0) / settings.chunkSize));

  // Load chapters into local cache when reader opens
  const chaptersForDoc = useChaptersStore(s => (id ? s.byDoc[id] : undefined));
  const chapters = chaptersForDoc ?? EMPTY_CHAPTERS;
  const setChapters = useChaptersStore(s => s.set);
  const epubRepairTriedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!id || chapters.length > 0) return;
    chaptersCloud.load(id).then(rows => { if (rows.length) setChapters(id, rows); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (!doc || !user || doc.format !== 'epub' || !doc.storagePath) return;
    if (!/\[object\s+HTMLHtmlElement\]/i.test(doc.text)) return;
    if (epubRepairTriedRef.current === doc.id) return;
    epubRepairTriedRef.current = doc.id;

    (async () => {
      try {
        toast.info('Repairing EPUB text…');
        const downloaded = await supabase.storage.from('documents').download(doc.storagePath!);
        if (downloaded.error || !downloaded.data) throw downloaded.error ?? new Error('Could not download EPUB');
        const file = new File([downloaded.data], `${doc.title}.epub`, { type: 'application/epub+zip' });
        const ep = await extractEpub(file);
        const cleaned = ruleClean(ep.text, settings).text;
        const totalWords = countWords(cleaned);
        if (totalWords < 200 || /\[object\s+HTMLHtmlElement\]/i.test(cleaned)) throw new Error('EPUB repair did not find readable text');

        await cloud.replaceDocumentContent(doc.id, ep.text, cleaned);
        await cloud.updatePosition(doc.id, 0);
        useStore.setState(s => ({
          documents: s.documents.map(d => d.id === doc.id ? { ...d, text: cleaned, wordCount: totalWords, position: 0, title: ep.title || d.title, coverUrl: ep.coverDataUrl ?? d.coverUrl } : d),
        }));

        if (chapters.length) await chaptersCloud.deleteMany(chapters.map(c => c.id));
        const detected = fromOffsets(ep.chapters, 'epub_native');
        const anchored = reanchorChapters(detected.chapters, cleaned);
        const finalDetection = isPoorChapterSplit(anchored, totalWords) ? splitEqual(cleaned) : { ...detected, chapters: anchored };
        const inserted = await chaptersCloud.insertDetected(user.id, doc.id, finalDetection.chapters, finalDetection.method, totalWords);
        setChapters(doc.id, inserted);
        toast.success('EPUB repaired.');
      } catch (e: any) {
        toast.error(e?.message ?? 'Could not repair EPUB');
      }
    })();
  }, [doc, user, settings, chapters, setChapters]);

  // One-time repair: re-anchor existing chapters to the real in-book headings.
  // Older imports often stored table-of-contents entries as tiny chapters.
  const reanchorTriedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!doc || !id || chapters.length === 0) return;
    if (reanchorTriedRef.current === id) return;
    const totalRawWords = tokenize(doc.text).length;
    const looksBroken =
      chapters[0].startPosition !== 0 ||
      chapters.some(c => c.startPosition > totalRawWords) ||
      chapters.filter(c => c.wordCount < 25).length >= Math.min(8, Math.floor(chapters.length * 0.25));
    if (!looksBroken) return;
    reanchorTriedRef.current = id;
    import('@/lib/chapterAnchor').then(({ reanchorChapters }) => {
      const anchored = reanchorChapters(
        chapters.map(c => ({ id: c.id, title: c.title, startPosition: c.startPosition })),
        doc.text,
      );
      const usedSplitFallback = isPoorChapterSplit(anchored, totalRawWords) && doc.format === 'epub';
      const finalAnchors = usedSplitFallback ? splitEqual(doc.text).chapters : anchored;
      if (usedSplitFallback && user) {
        chaptersCloud.deleteMany(chapters.map(c => c.id)).catch(() => {});
        chaptersCloud.insertDetected(user.id, id, finalAnchors, 'pdf_split', totalRawWords)
          .then(inserted => setChapters(id, inserted))
          .catch(() => {});
        return;
      }
      const byId = new Map(chapters.map(c => [c.id, c]));
      const repaired: Chapter[] = finalAnchors.map((a, i) => {
        const source = (a.id ? byId.get(a.id) : undefined) ?? chapters[i] ?? chapters[0];
        const start = a.startPosition;
        const end = i + 1 < finalAnchors.length
          ? finalAnchors[i + 1].startPosition
          : totalRawWords;
        return { ...source, title: a.title, chapterNumber: i + 1, queueOrder: i, startPosition: start, endPosition: end, wordCount: Math.max(0, end - start) };
      });
      setChapters(id, repaired);
      const keptIds = new Set(repaired.map(c => c.id));
      chaptersCloud.deleteMany(chapters.filter(c => !keptIds.has(c.id)).map(c => c.id)).catch(() => {});
      // Persist quietly
      repaired.forEach(c => {
        chaptersCloud.update(c.id, {
          title: c.title,
          chapterNumber: c.chapterNumber,
          queueOrder: c.queueOrder,
          startPosition: c.startPosition,
          endPosition: c.endPosition,
          wordCount: c.wordCount,
        }).catch(() => {});
      });
    });
  }, [id, doc, chapters, setChapters]);

  // Auto re-detect chapters from text when stored chapters are a generic
  // equal-word "Part 1..N" split but the body actually contains "Chapter N" /
  // "Part I" headings. Runs once per document.
  const redetectTriedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!doc || !id || !user || chapters.length === 0) return;
    if (redetectTriedRef.current === id) return;
    const allGeneric = chapters.every(c => c.detectionMethod === 'pdf_split' || /^part\s+\d+$/i.test(c.title));
    if (!allGeneric) return;
    redetectTriedRef.current = id;
    import('@/lib/textChapters').then(({ detectChaptersFromText }) => {
      const result = detectChaptersFromText(doc.text);
      if (!result || result.chapters.length <= chapters.length) return;
      const totalWords = tokenize(doc.text).length;
      chaptersCloud.replaceAll(user.id, id, result.chapters, result.method, totalWords)
        .then(rows => {
          setChapters(id, rows);
          toast.success(`Found ${rows.length} chapters in the text.`);
        })
        .catch(() => {});
    });
  }, [id, doc, user, chapters, setChapters]);

  const tokens = useMemo(() => {
    if (!doc) return [];
    return chunkTokens(tokenize(doc.text), settings.chunkSize);
  }, [doc, settings.chunkSize]);

  const player = useRsvpPlayer({
    tokens,
    initialIndex: Math.min(Math.floor((doc?.position ?? 0) / settings.chunkSize), Math.max(0, tokens.length - 1)),
    wpm: settings.wpm,
    speedRamp: settings.speedRamp,
    externalDrive: settings.voiceover && settings.voiceMode === 'sentence', // TTS drives index in sentence mode
  });

  // persist position throttled — local + cloud
  useEffect(() => {
    if (!doc) return;
    const t = window.setTimeout(() => {
      const wordPos = player.index * settings.chunkSize;
      updatePosition(doc.id, wordPos);
      cloud.updatePosition(doc.id, wordPos).catch(() => {});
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

  const skipSeconds = useCallback((dir: 1 | -1) => {
    const chunks = Math.max(1, Math.round((settings.wpm / 60) * 10 / settings.chunkSize));
    player.seek(player.index + dir * chunks);
  }, [player, settings.wpm, settings.chunkSize]);
  const rewind10s = useCallback(() => skipSeconds(-1), [skipSeconds]);
  const forward10s = useCallback(() => skipSeconds(1), [skipSeconds]);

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
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.code === 'Space') { e.preventDefault(); player.toggle(); }
      else if (e.code === 'Escape') { if (lyricsOpen) setLyricsOpen(false); else navigate(-1); }
      else if (e.code === 'KeyR') rewind10s();
      else if (e.code === 'KeyF') setHyperfocus(h => !h);
      else if (e.code === 'ArrowUp') { e.preventDefault(); setSettings({ wpm: Math.min(1200, Math.round(settings.wpm * 1.1)) }); }
      else if (e.code === 'ArrowDown') { e.preventDefault(); setSettings({ wpm: Math.max(100, Math.round(settings.wpm * 0.9)) }); }
      else if (e.code === 'ArrowLeft') { e.preventDefault(); setSettings({ wpm: Math.max(100, Math.round(settings.wpm * 0.9)) }); }
      else if (e.code === 'ArrowRight') { e.preventDefault(); setSettings({ wpm: Math.min(1200, Math.round(settings.wpm * 1.1)) }); }
      else if (e.code === 'BracketRight') jumpSentence(1);
      else if (e.code === 'BracketLeft') jumpSentence(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [player, navigate, rewind10s, setSettings, settings.wpm, jumpSentence, lyricsOpen]);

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

  // ---- TTS voiceover (drives RSVP index for perfect sync) ----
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
  const ttsCancelRef = useRef<(() => void) | null>(null);
  const playerRef = useRef(player);
  playerRef.current = player;

  // word mode: speak each word AFTER it shows; do not advance the visual via
  // a separate clock — the RSVP timer cadence and `synth.cancel()` keep them
  // tightly coupled because each new index triggers exactly one utterance.
  useEffect(() => {
    if (!settings.voiceover || !player.playing || settings.voiceMode !== 'word') return;
    if (player.token) speakWord(player.token.word);
  }, [player.index, player.playing, settings.voiceover, settings.voiceMode, player.token, speakWord]);

  // sentence mode: speech is the clock. When a new sentence is reached,
  // speak it and advance the visual word index from `onboundary` events so
  // the highlighted word always matches the spoken word.
  useEffect(() => {
    if (!settings.voiceover || !player.playing || settings.voiceMode !== 'sentence') return;
    // sentence start <= player.index
    let start = 0;
    for (const i of sentBoundaries) { if (i < player.index) start = i + 1; else break; }
    if (start === lastSentenceStart.current) return;
    lastSentenceStart.current = start;
    const end = sentBoundaries.find(i => i >= player.index) ?? tokens.length - 1;
    const sliceTokens = tokens.slice(start, end + 1);
    const sentence = sliceTokens.map(t => t.word).join(' ');
    if (!sentence.trim()) return;

    // Build cumulative char offsets so we can map onboundary -> token index.
    const offsets: number[] = [];
    let acc = 0;
    for (const t of sliceTokens) { offsets.push(acc); acc += t.word.length + 1; }

    if (ttsCancelRef.current) ttsCancelRef.current();
    const sentenceEnd = end; // capture token index of last word in sentence
    ttsCancelRef.current = speakSentence(
      sentence,
      (charIndex) => {
        let idx = 0;
        for (let i = 0; i < offsets.length; i++) {
          if (offsets[i] <= charIndex) idx = i; else break;
        }
        const target = start + idx;
        const cur = playerRef.current.index;
        if (target !== cur) playerRef.current.seek(target);
      },
      () => {
        // sentence finished — advance past it so the next effect tick speaks the next sentence
        const cur = playerRef.current.index;
        if (cur <= sentenceEnd) playerRef.current.seek(sentenceEnd + 1);
      },
    );
  }, [player.index, player.playing, settings.voiceover, settings.voiceMode, sentBoundaries, tokens, speakSentence]);

  // stop speech on pause / unmount / toggle off
  useEffect(() => {
    if (!player.playing || !settings.voiceover) {
      cancelSpeech();
      ttsCancelRef.current = null;
      lastSentenceStart.current = -1;
    }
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

  // Chapter awareness
  const wordIndex = player.index * settings.chunkSize;
  const currentChapter = useMemo(() => {
    if (chapters.length === 0) return null;
    let c: Chapter | null = null;
    for (let i = chapters.length - 1; i >= 0; i--) {
      if (wordIndex >= chapters[i].startPosition) { c = chapters[i]; break; }
    }
    return c;
  }, [chapters, wordIndex]);

  // Chapter-end interstitial state
  const [chapterDone, setChapterDone] = useState<{ chapter: Chapter; wordsRead: number; secondsTaken: number } | null>(null);
  const [bookDone, setBookDone] = useState(false);
  const lastChapterIdRef = useRef<string | null>(null);
  const chapterStartRef = useRef<{ ts: number; wordIdx: number } | null>(null);

  // Detect chapter crossings
  useEffect(() => {
    if (!currentChapter) return;
    if (lastChapterIdRef.current === null) {
      lastChapterIdRef.current = currentChapter.id;
      chapterStartRef.current = { ts: Date.now(), wordIdx: wordIndex };
      return;
    }
    if (currentChapter.id !== lastChapterIdRef.current) {
      const prev = chapters.find(c => c.id === lastChapterIdRef.current);
      const start = chapterStartRef.current;
      const wordsRead = start ? Math.max(0, wordIndex - start.wordIdx) : 0;
      // Only treat as a real completion if the user actually read most of the previous
      // chapter while playing. Otherwise this is a manual seek/skip — just update refs.
      const reallyCompleted =
        !!prev && player.playing &&
        wordsRead >= Math.max(50, Math.floor((prev.wordCount || 0) * 0.6));
      if (reallyCompleted && prev) {
        const secondsTaken = start ? Math.round((Date.now() - start.ts) / 1000) : 0;
        chaptersCloud.update(prev.id, { status: 'completed', completedAt: Date.now() }).catch(() => {});
        useChaptersStore.getState().patch(doc!.id, prev.id, { status: 'completed', completedAt: Date.now() });
        if (user) {
          chaptersCloud.recordSession({
            chapterId: prev.id, userId: user.id,
            startedAt: start?.ts ?? Date.now(), endedAt: Date.now(),
            wordsRead, avgWpm: settings.wpm, completionPercentage: 100,
          }).catch(() => {});
        }
        player.pause();
        setChapterDone({ chapter: prev, wordsRead, secondsTaken });
      }
      lastChapterIdRef.current = currentChapter.id;
      chapterStartRef.current = { ts: Date.now(), wordIdx: wordIndex };
    }
  }, [currentChapter, wordIndex, chapters, player.playing]);

  // Detect book complete (reached end)
  useEffect(() => {
    if (player.index >= tokens.length && tokens.length > 0 && chapters.length > 0) {
      // last chapter done
      const last = chapters[chapters.length - 1];
      if (last && lastChapterIdRef.current === last.id && !chapterDone) {
        setBookDone(true);
      }
    }
  }, [player.index, tokens.length, chapters, chapterDone]);

  const skipChapter = useCallback(() => {
    if (!currentChapter || !doc) return;
    chaptersCloud.update(currentChapter.id, { status: 'skipped' }).catch(() => {});
    useChaptersStore.getState().patch(doc.id, currentChapter.id, { status: 'skipped' });
    const next = nextQueuedChapter(chapters, currentChapter.id);
    if (next) {
      lastChapterIdRef.current = next.id;
      chapterStartRef.current = { ts: Date.now(), wordIdx: next.startPosition };
      player.seek(Math.floor(next.startPosition / settings.chunkSize));
    } else {
      setBookDone(true);
    }
  }, [currentChapter, doc, chapters, player, settings.chunkSize]);

  const restartChapter = useCallback(() => {
    if (!currentChapter) return;
    player.seek(Math.floor(currentChapter.startPosition / settings.chunkSize));
  }, [currentChapter, player, settings.chunkSize]);

  // Seek to an absolute word index, pre-arming chapter refs so we don't
  // misinterpret the jump as "finished previous chapter".
  const seekToWord = useCallback((absWordIdx: number) => {
    const target = chapters.find(c => absWordIdx >= c.startPosition && absWordIdx < c.endPosition);
    if (target) {
      lastChapterIdRef.current = target.id;
      chapterStartRef.current = { ts: Date.now(), wordIdx: absWordIdx };
    }
    player.seek(Math.floor(absWordIdx / settings.chunkSize));
  }, [chapters, player, settings.chunkSize]);

  if (!doc) {
    return <div className="min-h-screen grid place-items-center"><Button onClick={() => navigate('/library')}>Back to library</Button></div>;
  }

  const progress = (player.index / Math.max(1, tokens.length)) * 100;

  return (
    <div
      className={`min-h-screen flex flex-col bg-background safe-x relative overflow-hidden ${hyperfocus ? 'fixed inset-0 z-50' : ''}`}
      onMouseMove={() => setShowControls(true)}>
      {/* Spotlight */}
      <div aria-hidden className="absolute inset-0 pointer-events-none"
        style={{ background: 'radial-gradient(60% 40% at 50% 50%, rgba(255,255,255,0.025) 0%, transparent 60%)' }} />

      {/* Top progress line */}
      <div className="absolute top-0 left-0 right-0 h-0.5 bg-foreground/[0.04]">
        <div className="h-full transition-[width] duration-100"
          style={{
            width: `${progress}%`,
            background: 'linear-gradient(90deg, transparent, hsl(var(--accent)))',
            boxShadow: '0 0 12px hsl(var(--accent) / 0.18)',
          }} />
      </div>

      {/* Top bar — exit + recover */}
      <header className={`absolute top-6 left-0 right-0 px-8 flex items-center justify-between safe-top transition-opacity duration-300 z-20 ${showControls ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
        <button onClick={() => navigate(-1)} className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full backdrop-blur-md border border-hairline text-text-2 hover:text-text-1 transition-colors"
          style={{ background: 'hsl(var(--surface) / 0.7)' }}>
          <X className="w-3.5 h-3.5" />
          <span className="text-xs tracking-wide">Close</span>
        </button>
        <div className="font-mono text-xs text-text-2 uppercase tracking-[0.06em] truncate max-w-md">
          {doc.title}{doc.author ? ` · ${doc.author}` : ''}
        </div>
        <div className="flex items-center gap-2">
          <SyncQualityBadge chapters={chapters} totalWords={doc.wordCount} />
          <JumpToWord
            totalWords={doc.wordCount}
            wpm={settings.wpm}
            onJump={(w) => seekToWord(w)}
            compact
          />
          <button onClick={rewind10s}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full backdrop-blur-md border text-accent transition-colors"
            style={{ background: 'hsl(var(--accent) / 0.06)', borderColor: 'hsl(var(--accent) / 0.20)' }}>
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="text-xs tracking-wide">Recover · 10s</span>
          </button>
        </div>
      </header>

      {/* Word display - touch gesture surface */}
      <div {...bind()} className="flex-1 flex flex-col items-center justify-center px-6 reader-touch relative">
        <div className="w-full max-w-3xl">
          <WordDisplay
            token={player.token}
            fontSizeClass={fontSizePx(settings.fontSize)}
            fontFamilyClass={fontFamilyClass(settings.fontFamily)}
            letterSpacing={settings.letterSpacing}
            highSpeed={settings.wpm >= 600}
          />
          {player.showBreak && <div className="mx-auto mt-12 h-px w-32 bg-accent/40 animate-sweep origin-left" />}
        </div>

        {/* WPM readout — faint */}
        <div className="absolute top-[34%] left-1/2 -translate-x-1/2 font-mono text-[11px] tracking-[0.3em] uppercase text-text-3 pointer-events-none">
          {settings.wpm} wpm · {Math.round(progress)}%
        </div>

        {!player.playing && player.index === 0 && (
          <div className="mt-12 text-center space-y-4">
            <p className="text-text-2 text-sm">Press <kbd className="px-2 py-0.5 rounded bg-surface-2 text-xs font-mono">Space</kbd> to start</p>
            <Button size="lg" onClick={player.play} className="rounded-full px-8 animate-pulse-glow"
              style={{ background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>
              <Play className="w-5 h-5 mr-2" /> Start reading
            </Button>
          </div>
        )}

        {!player.playing && player.index > 0 && player.index === startIndexRef.current && startIndexRef.current > 0 && (
          <div className="mt-12 text-center space-y-3">
            <div className="font-mono text-[10px] tracking-[0.3em] uppercase text-text-3">Last left off</div>
            <div className="text-text-2 text-sm">
              {currentChapter ? <>Chapter {chapterLabel(currentChapter)} · {currentChapter.title}</> : <>{Math.round(progress)}% through</>}
            </div>
            <div className="flex items-center justify-center gap-3 pt-1">
              <Button size="lg" onClick={player.play} className="rounded-full px-8 animate-pulse-glow"
                style={{ background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>
                <Play className="w-5 h-5 mr-2" /> Resume
              </Button>
              <Button size="lg" variant="ghost" onClick={() => player.seek(0)}
                className="rounded-full px-6 text-text-2 hover:text-text-1">
                Start over
              </Button>
            </div>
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

      {/* Audiobook-style scrubber: chapter in RSVP mode, whole-book in lyrics mode */}
      <div className={`absolute bottom-28 left-0 right-0 px-6 transition-opacity duration-300 z-50 ${showControls || lyricsOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
        {lyricsOpen ? (
          <BookScrubber chapters={chapters} totalWords={doc.wordCount} wordIndex={wordIndex} wpm={settings.wpm} onSeek={seekToWord} />
        ) : currentChapter ? (
          <ChapterScrubber chapter={currentChapter} wordIndex={wordIndex} wpm={settings.wpm} onSeek={seekToWord} />
        ) : null}
      </div>

      {/* Bottom controls */}
      <footer className={`absolute bottom-8 left-0 right-0 flex justify-center safe-bottom transition-all duration-300 z-50 ${showControls || lyricsOpen ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none'}`}>
        <div className="flex items-center gap-4 px-5 py-3 rounded-full border border-hairline backdrop-blur-xl"
          style={{ background: 'hsl(var(--surface) / 0.7)' }}>
          <Button variant="ghost" size="icon" onClick={rewind10s} title="Back 10s" className="text-text-2 hover:text-text-1 relative">
            <RotateCcw className="w-4 h-4" />
            <span className="absolute -bottom-0.5 right-0 text-[8px] font-mono text-text-3">10</span>
          </Button>
          <div className="w-px h-5 bg-foreground/[0.10]" />
          <button onClick={player.toggle}
            className="w-12 h-12 rounded-full grid place-items-center border transition-all"
            style={{
              background: player.playing ? 'hsl(var(--accent) / 0.10)' : 'hsl(var(--text-1))',
              color: player.playing ? 'hsl(var(--accent))' : 'hsl(var(--background))',
              borderColor: 'hsl(var(--foreground) / 0.10)',
              boxShadow: player.playing ? '0 0 24px hsl(var(--accent) / 0.18)' : 'none',
            }}>
            {player.playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>
          <div className="w-px h-5 bg-foreground/[0.10]" />
          <div className="hidden sm:flex items-center gap-3">
            <span className="font-mono text-[11px] text-text-2 tracking-wider">WPM</span>
            <Slider value={[settings.wpm]} min={100} max={1200} step={10}
              onValueChange={([v]) => setSettings({ wpm: v })} className="w-44" />
            <span className="font-mono text-sm text-text-1 w-11 text-right tabular-nums">{settings.wpm}</span>
          </div>
          <div className="w-px h-5 bg-foreground/[0.10]" />
          <ReaderSettingsPanel onOpenChange={(o) => { if (o && player.playing) player.pause(); }} />
          <Button
            variant="ghost" size="icon"
            onClick={() => setSettings({ voiceover: !settings.voiceover })}
            title="Voiceover"
            className={settings.voiceover ? 'text-accent' : 'text-text-2'}>
            {settings.voiceover ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </Button>
          <Button variant="ghost" size="icon" onClick={forward10s} title="Forward 10s" className="text-text-2 hover:text-text-1 relative">
            <RotateCcw className="w-4 h-4 scale-x-[-1]" />
            <span className="absolute -bottom-0.5 right-0 text-[8px] font-mono text-text-3">10</span>
          </Button>
          <div className="w-px h-5 bg-foreground/[0.10]" />
          {/* Chapter drawer trigger */}
          <ChapterDrawer
            documentId={doc.id}
            documentTitle={doc.title}
            position={wordIndex}
            totalWords={doc.wordCount}
            wpm={settings.wpm}
            onSeek={(w) => seekToWord(w)}
          />
          <Button
            variant="ghost" size="icon"
            onClick={() => setLyricsOpen(o => !o)}
            title={lyricsOpen ? 'Back to RSVP' : 'Lyrics view'}
            className={lyricsOpen ? 'text-accent' : 'text-text-2 hover:text-text-1'}>
            <AlignLeft className="w-4 h-4" />
          </Button>
          {/* Overflow menu: skip / restart chapter */}
          <div className="relative">
            <Button variant="ghost" size="icon" onClick={() => setShowMore(o => !o)} title="More" className="text-text-2 hover:text-text-1">
              <MoreHorizontal className="w-4 h-4" />
            </Button>
            {showMore && currentChapter && (
              <div className="absolute bottom-12 right-0 z-40 rounded-xl border border-hairline backdrop-blur-xl py-1 min-w-[200px]"
                style={{ background: 'hsl(var(--surface) / 0.95)' }}
                onMouseLeave={() => setShowMore(false)}>
                <button onClick={() => { setShowMore(false); skipChapter(); }}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-text-2 hover:text-text-1 hover:bg-foreground/[0.04] text-left">
                  <SkipForward className="w-3.5 h-3.5" /> Skip chapter
                </button>
                <button onClick={() => { setShowMore(false); restartChapter(); }}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-[13px] text-text-2 hover:text-text-1 hover:bg-foreground/[0.04] text-left">
                  <Repeat className="w-3.5 h-3.5" /> Restart chapter
                </button>
              </div>
            )}
          </div>
        </div>
      </footer>

      {/* Chapter complete interstitial */}
      {chapterDone && (
        <ChapterCompleteScreen
          chapter={chapterDone.chapter}
          wordsRead={chapterDone.wordsRead}
          secondsTaken={chapterDone.secondsTaken}
          hasNext={!!nextQueuedChapter(chapters, chapterDone.chapter.id)}
          onNext={() => {
            const next = nextQueuedChapter(chapters, chapterDone.chapter.id);
            setChapterDone(null);
            if (next) {
              // Pre-arm refs so the upcoming seek isn't re-detected as a completion.
              lastChapterIdRef.current = next.id;
              chapterStartRef.current = { ts: Date.now(), wordIdx: next.startPosition };
              player.seek(Math.floor(next.startPosition / settings.chunkSize));
              player.play();
            } else {
              setBookDone(true);
            }
          }}
          onBreak={() => { setChapterDone(null); }}
        />
      )}

      {/* Lyrics (full-text) view */}
      {lyricsOpen && (
        <LyricsView
          tokens={tokens}
          currentIndex={player.index}
          chapters={chapters}
          chunkSize={settings.chunkSize}
          currentChapter={currentChapter}
          wordIndex={wordIndex}
          totalWords={doc.wordCount}
          documentId={doc.id}
          documentTitle={doc.title}
          wpm={settings.wpm}
          onSeekChunk={(chunkIdx, closeAfter) => {
            seekToWord(chunkIdx * settings.chunkSize);
            if (closeAfter) {
              setLyricsOpen(false);
              if (!player.playing) player.play();
            }
          }}
          onSeekWord={(w) => seekToWord(w)}
          onClose={() => setLyricsOpen(false)}
        />
      )}

      {/* Book complete celebration */}
      {bookDone && (
        <BookCompleteScreen
          title={doc.title}
          author={doc.author}
          wordsRead={doc.wordCount}
          totalSeconds={Math.max(60, Math.round(doc.wordCount / Math.max(60, settings.wpm) * 60))}
          avgWpm={settings.wpm}
          daysToFinish={Math.max(1, Math.round((Date.now() - doc.createdAt) / 86400000))}
          onClose={() => { setBookDone(false); navigate('/library'); }}
        />
      )}
    </div>
  );
}
