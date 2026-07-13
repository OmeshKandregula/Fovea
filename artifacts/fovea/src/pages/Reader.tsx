import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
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
import { useRoomChannel } from '@/hooks/use-room-channel';
import { Confetti } from '@/components/Confetti';
import { toast } from 'sonner';

const EMPTY_CHAPTERS: Chapter[] = [];

export default function Reader() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const roomCode = searchParams.get('room')?.toUpperCase() ?? null;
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
  const [confettiActive, setConfettiActive] = useState(false);
  const streakShownRef = useRef(false);
  const streak = useStore(s => s.streak);
  const [sliderWpm, setSliderWpm] = useState(settings.wpm);
  useEffect(() => { setSliderWpm(settings.wpm); }, [settings.wpm]);
  const [sliderVolume, setSliderVolume] = useState(settings.voiceVolume);
  useEffect(() => { setSliderVolume(settings.voiceVolume); }, [settings.voiceVolume]);
  const sessionStart = useRef(Date.now());
  const startIndexRef = useRef(Math.floor((doc?.position ?? 0) / settings.chunkSize));

  // Load chapters into local cache when reader opens
  const chaptersForDoc = useChaptersStore(s => (id ? s.byDoc[id] : undefined));
  const chapters = chaptersForDoc ?? EMPTY_CHAPTERS;
  const setChapters = useChaptersStore(s => s.set);
  useEffect(() => {
    if (!id || chapters.length > 0) return;
    chaptersCloud.load(id).then(rows => { if (rows.length) setChapters(id, rows); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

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
      const byId = new Map(chapters.map(c => [c.id, c]));
      const repaired: Chapter[] = anchored.map((a, i) => {
        const source = (a.id ? byId.get(a.id) : undefined) ?? chapters[i] ?? chapters[0];
        const start = a.startPosition;
        const end = i + 1 < anchored.length
          ? anchored[i + 1].startPosition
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

  const tokens = useMemo(() => {
    if (!doc) return [];
    return chunkTokens(tokenize(doc.text), settings.chunkSize);
  // doc.text/chunkSize are the only fields that affect tokenization;
  // using doc as dep would retokenize every 600ms when updatePosition fires.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc?.text, settings.chunkSize]);

  const player = useRsvpPlayer({
    tokens,
    initialIndex: Math.min(Math.floor((doc?.position ?? 0) / settings.chunkSize), Math.max(0, tokens.length - 1)),
    wpm: settings.wpm,
    speedRamp: settings.speedRamp,
    externalDrive: settings.voiceover && settings.voiceMode === 'sentence', // TTS drives index in sentence mode
  });

  const wordIndex = player.index * settings.chunkSize;
  const docId = doc?.id;

  // If the document arrives after mount (cloud hydration finishing), apply its
  // saved position once — useState only captures initialIndex at mount, and
  // without this the position persister below would overwrite the saved spot with 0.
  const appliedInitialRef = useRef(false);
  useEffect(() => {
    if (!doc || tokens.length === 0 || appliedInitialRef.current) return;
    appliedInitialRef.current = true;
    const target = Math.min(Math.floor(doc.position / settings.chunkSize), Math.max(0, tokens.length - 1));
    if (target > 0 && player.index === 0) {
      player.seek(target);
      startIndexRef.current = target;
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId, tokens.length]);

  // persist position throttled — local + cloud. Depend on doc id, NOT the doc
  // object: updatePosition replaces the doc (new lastReadAt) on every write, so
  // a `doc` dep re-arms this timer forever — a 600ms local+network write loop.
  useEffect(() => {
    if (!docId) return;
    const t = window.setTimeout(() => {
      const wordPos = player.index * settings.chunkSize;
      updatePosition(docId, wordPos);
      cloud.updatePosition(docId, wordPos).catch(() => {});
    }, 600);
    return () => window.clearTimeout(t);
  }, [player.index, docId, settings.chunkSize, updatePosition]);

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
    const chunks = Math.max(1, Math.round((settingsRef.current.wpm / 60) * 10 / settingsRef.current.chunkSize));
    playerRef.current.seek(playerRef.current.index + dir * chunks);
  }, []);
  const rewind10s = useCallback(() => skipSeconds(-1), [skipSeconds]);
  const forward10s = useCallback(() => skipSeconds(1), [skipSeconds]);

  const sentBoundaries = useMemo(() => sentenceIndexes(tokens), [tokens]);
  const jumpSentence = useCallback((dir: 1 | -1) => {
    const cur = playerRef.current.index;
    if (dir === 1) {
      const next = sentBoundaries.find(i => i > cur);
      if (next != null) playerRef.current.seek(next + 1);
    } else {
      const prev = [...sentBoundaries].reverse().find(i => i < cur - 1);
      playerRef.current.seek(prev != null ? prev + 1 : 0);
    }
  }, [sentBoundaries]);

  // keyboard
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.code === 'Space') { e.preventDefault(); playerRef.current.toggle(); }
      else if (e.code === 'Escape') { if (lyricsOpen) setLyricsOpen(false); else navigate(-1); }
      else if (e.code === 'KeyR') rewind10s();
      else if (e.code === 'KeyF') setHyperfocus(h => !h);
      else if (e.code === 'ArrowUp') { e.preventDefault(); setSettings({ wpm: Math.min(1200, Math.round(settingsRef.current.wpm * 1.1)) }); }
      else if (e.code === 'ArrowDown') { e.preventDefault(); setSettings({ wpm: Math.max(100, Math.round(settingsRef.current.wpm * 0.9)) }); }
      else if (e.code === 'ArrowLeft') { e.preventDefault(); if (!playerRef.current.playing) playerRef.current.step(-1); }
      else if (e.code === 'ArrowRight') { e.preventDefault(); if (!playerRef.current.playing) playerRef.current.step(1); }
      else if (e.code === 'BracketRight') jumpSentence(1);
      else if (e.code === 'BracketLeft') jumpSentence(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate, rewind10s, setSettings, jumpSentence, lyricsOpen]);

  // auto-hide controls
  useEffect(() => {
    if (!player.playing) { setShowControls(true); return; }
    const t = window.setTimeout(() => setShowControls(false), 1800);
    return () => window.clearTimeout(t);
  }, [player.playing]);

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
  const ttsGenRef = useRef(0);
  const playerRef = useRef(player);
  playerRef.current = player;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  // ── Room presence ──────────────────────────────────────────────────────────
  const roomUserName = user?.email?.split('@')[0] ?? 'Reader';
  const { members: roomMembers, trackUpdate: trackRoom } = useRoomChannel(
    roomCode, user?.id ?? '', roomUserName,
    {
      onJoin: (m) => toast(`👋 ${m.name} joined the room`, { duration: 3000 }),
      onLeave: (m) => toast(`${m.name} left the room`, { duration: 2000 }),
    },
  );
  const roomPartners = roomMembers.filter(m => m.user_id !== (user?.id ?? ''));

  // Broadcast play/pause + progress every ~5s and on play/pause toggle
  const lastRoomTrackRef = useRef({ playing: false, at: 0 });
  useEffect(() => {
    if (!roomCode || !doc) return;
    const now = Date.now();
    const pct = Math.min(1, wordIndex / Math.max(1, doc.wordCount));
    // Always broadcast play/pause transitions (a pause inside the throttle
    // window must still go out, or partners see "reading" forever); throttle
    // progress-only updates to every 5s.
    if (player.playing !== lastRoomTrackRef.current.playing || now - lastRoomTrackRef.current.at > 5000) {
      lastRoomTrackRef.current = { playing: player.playing, at: now };
      trackRoom({ reading: player.playing, doc_id: doc.id, doc_title: doc.title, progress: pct });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.playing, Math.floor(wordIndex / 200)]); // update every ~200 words

  // Notify when a partner starts/pauses reading the same book
  const prevPartnerReadingRef = useRef<Record<string, boolean>>({});
  useEffect(() => {
    roomPartners.forEach(m => {
      const was = prevPartnerReadingRef.current[m.user_id];
      if (was === false && m.reading && m.doc_id === doc?.id) {
        toast(`📖 ${m.name} is reading this book with you`, { duration: 3500 });
      }
      prevPartnerReadingRef.current[m.user_id] = m.reading;
    });
  }, [roomPartners, doc?.id]);

  // ── Streak celebration ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!player.playing || streakShownRef.current) return;
    const wordsRead = (player.index - startIndexRef.current) * settings.chunkSize;
    if (wordsRead < 80) return;
    const today = new Date().toISOString().slice(0, 10);
    const todayWordsBefore = streak.history[today] ?? 0;
    if (todayWordsBefore < 50) {
      // First meaningful read of the day — celebrate streak
      streakShownRef.current = true;
      const newCount = streak.count + (streak.lastReadDate !== today ? 1 : 0);
      const milestones = [7, 14, 30, 60, 100, 365];
      const isMilestone = milestones.includes(newCount);
      if (isMilestone) {
        setConfettiActive(true);
        setTimeout(() => setConfettiActive(false), 4500);
        toast.custom(() => (
          <div className="flex items-center gap-3 px-4 py-3 rounded-2xl border border-hairline"
            style={{ background: 'hsl(var(--surface))', boxShadow: 'var(--shadow-soft)' }}>
            <span className="text-2xl">🔥</span>
            <div>
              <div className="font-display font-medium text-text-1">{newCount}-day streak!</div>
              <div className="text-[12px] text-text-3">Keep the momentum going.</div>
            </div>
          </div>
        ), { duration: 5000 });
      } else if (newCount > 1) {
        toast.custom(() => (
          <div className="flex items-center gap-3 px-4 py-3 rounded-2xl border border-hairline"
            style={{ background: 'hsl(var(--surface))', boxShadow: 'var(--shadow-soft)' }}>
            <span className="text-xl">🔥</span>
            <div>
              <div className="font-display font-medium text-text-1">{newCount} days in a row</div>
              <div className="text-[12px] text-text-3">Streak secured for today.</div>
            </div>
          </div>
        ), { duration: 3500 });
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.playing, Math.floor((player.index - startIndexRef.current) / 40)]);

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
    // Binary search: last sentBoundary < player.index → sentence start
    let lo = 0, hi = sentBoundaries.length - 1, start = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (sentBoundaries[mid] < player.index) { start = sentBoundaries[mid] + 1; lo = mid + 1; }
      else hi = mid - 1;
    }
    if (start === lastSentenceStart.current) return;
    lastSentenceStart.current = start;
    // Binary search: first sentBoundary >= player.index → sentence end
    lo = 0; hi = sentBoundaries.length - 1;
    let end = tokens.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (sentBoundaries[mid] >= player.index) { end = sentBoundaries[mid]; hi = mid - 1; }
      else lo = mid + 1;
    }
    const sliceTokens = tokens.slice(start, end + 1);
    const sentence = sliceTokens.map(t => t.word).join(' ');
    if (!sentence.trim()) return;

    // Build cumulative char offsets so we can map onboundary -> token index.
    const offsets: number[] = [];
    let acc = 0;
    for (const t of sliceTokens) { offsets.push(acc); acc += t.word.length + 1; }

    if (ttsCancelRef.current) ttsCancelRef.current();
    const sentenceEnd = end; // capture token index of last word in sentence
    const gen = ++ttsGenRef.current; // generation tag: if cancelled, onEnd is a no-op
    ttsCancelRef.current = speakSentence(
      sentence,
      (charIndex) => {
        if (ttsGenRef.current !== gen) return;
        let idx = 0;
        for (let i = 0; i < offsets.length; i++) {
          if (offsets[i] <= charIndex) idx = i; else break;
        }
        const target = start + idx;
        const cur = playerRef.current.index;
        if (target !== cur) playerRef.current.seek(target);
      },
      () => {
        // Don't advance if this utterance was cancelled (e.g. user paused)
        if (ttsGenRef.current !== gen) return;
        const cur = playerRef.current.index;
        if (cur <= sentenceEnd) playerRef.current.seek(sentenceEnd + 1);
      },
    );
  }, [player.index, player.playing, settings.voiceover, settings.voiceMode, sentBoundaries, tokens, speakSentence]);

  // stop speech on pause / unmount / toggle off
  useEffect(() => {
    if (!player.playing || !settings.voiceover) {
      ttsGenRef.current++; // invalidate any pending onEnd before cancelling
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

  // Chapter awareness (wordIndex hoisted above to avoid TDZ in earlier effects)

  // Always work from a position-sorted copy so currentChapter is never wrong
  // due to cloud/store returning chapters in a non-sequential order.
  const sortedChapters = useMemo(
    () => chapters.slice().sort((a, b) => a.startPosition - b.startPosition),
    [chapters],
  );

  const currentChapter = useMemo(() => {
    if (sortedChapters.length === 0) return null;
    let c: Chapter | null = null;
    for (let i = sortedChapters.length - 1; i >= 0; i--) {
      if (wordIndex >= sortedChapters[i].startPosition) { c = sortedChapters[i]; break; }
    }
    return c;
  }, [sortedChapters, wordIndex]);

  // When the chapters array is replaced (initial load or re-anchor), reset the
  // crossing-detection refs so the next word-flip re-initialises them cleanly
  // and we don't fire a false chapter-complete interstitial.
  useEffect(() => {
    lastChapterIdRef.current = null;
  }, [chapters]);

  // Chapter-end interstitial state
  const [chapterDone, setChapterDone] = useState<{ chapter: Chapter; wordsRead: number; secondsTaken: number } | null>(null);
  const [bookDone, setBookDone] = useState(false);
  const lastChapterIdRef = useRef<string | null>(null);
  const chapterStartRef = useRef<{ ts: number; wordIdx: number } | null>(null);

  // Detect chapter crossings — only runs when currentChapter changes (at boundaries),
  // not on every word tick. wordIndex is read from refs to avoid dep.
  useEffect(() => {
    if (!currentChapter) return;
    const wordIndex = playerRef.current.index * settingsRef.current.chunkSize;
    if (lastChapterIdRef.current === null) {
      lastChapterIdRef.current = currentChapter.id;
      chapterStartRef.current = { ts: Date.now(), wordIdx: wordIndex };
      return;
    }
    if (currentChapter.id !== lastChapterIdRef.current) {
      const prev = sortedChapters.find(c => c.id === lastChapterIdRef.current);
      const start = chapterStartRef.current;
      const wordsRead = start ? Math.max(0, wordIndex - start.wordIdx) : 0;
      const reallyCompleted =
        !!prev && playerRef.current.playing &&
        wordsRead >= Math.max(50, Math.floor((prev.wordCount || 0) * 0.6));
      if (reallyCompleted && prev) {
        const secondsTaken = start ? Math.round((Date.now() - start.ts) / 1000) : 0;
        chaptersCloud.update(prev.id, { status: 'completed', completedAt: Date.now() }).catch(() => {});
        useChaptersStore.getState().patch(doc!.id, prev.id, { status: 'completed', completedAt: Date.now() });
        if (user) {
          chaptersCloud.recordSession({
            chapterId: prev.id, userId: user.id,
            startedAt: start?.ts ?? Date.now(), endedAt: Date.now(),
            wordsRead, avgWpm: settingsRef.current.wpm, completionPercentage: 100,
          }).catch(() => {});
        }
        player.pause();
        setChapterDone({ chapter: prev, wordsRead, secondsTaken });
      }
      lastChapterIdRef.current = currentChapter.id;
      chapterStartRef.current = { ts: Date.now(), wordIdx: wordIndex };
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentChapter, chapters]);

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
      playerRef.current.seek(Math.floor(next.startPosition / settingsRef.current.chunkSize));
    } else {
      setBookDone(true);
    }
  }, [currentChapter, doc, chapters]);

  const restartChapter = useCallback(() => {
    if (!currentChapter) return;
    playerRef.current.seek(Math.floor(currentChapter.startPosition / settingsRef.current.chunkSize));
  }, [currentChapter]);

  // Seek to an absolute word index, pre-arming chapter refs so we don't
  // misinterpret the jump as "finished previous chapter".
  const seekToWord = useCallback((absWordIdx: number) => {
    const target = sortedChapters.find(c => absWordIdx >= c.startPosition && absWordIdx < c.endPosition);
    if (target) {
      lastChapterIdRef.current = target.id;
      chapterStartRef.current = { ts: Date.now(), wordIdx: absWordIdx };
    }
    playerRef.current.seek(Math.floor(absWordIdx / settingsRef.current.chunkSize));
  }, [sortedChapters]);

  // Used by LyricsView: seek by chunk index (what the lyrics view tracks)
  const seekChunk = useCallback((chunkIdx: number, closeAfter?: boolean) => {
    seekToWord(chunkIdx * settingsRef.current.chunkSize);
    if (closeAfter) {
      setLyricsOpen(false);
      if (!playerRef.current.playing) playerRef.current.play();
    }
  }, [seekToWord]);

  if (!doc) {
    return <div className="min-h-screen grid place-items-center"><Button onClick={() => navigate('/library')}>Back to library</Button></div>;
  }

  const progress = (player.index / Math.max(1, tokens.length)) * 100;

  return (
    <div
      className={`min-h-screen flex flex-col bg-background safe-x relative overflow-hidden ${hyperfocus ? 'fixed inset-0 z-50' : ''}`}
      onMouseMove={() => setShowControls(true)}>
      <Confetti active={confettiActive} />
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
        <div className="flex items-center gap-2" />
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

      {/* Partner badge — shown above scrubber when in a room */}
      {roomCode && roomPartners.length > 0 && (
        <div className={`absolute bottom-[9.5rem] left-0 right-0 px-6 flex justify-center gap-2 transition-opacity duration-300 z-50 ${showControls || lyricsOpen ? 'opacity-100' : 'opacity-0'}`}>
          {roomPartners.map(p => {
            const samebook = p.doc_id === doc?.id;
            return (
              <div key={p.user_id}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-hairline backdrop-blur-md text-[11px] font-mono"
                style={{ background: 'hsl(var(--surface) / 0.85)', boxShadow: 'var(--shadow-soft)' }}>
                <div className="relative">
                  <div className="w-1.5 h-1.5 rounded-full"
                    style={{ background: p.reading ? 'hsl(var(--accent))' : 'hsl(var(--text-3))' }} />
                  {p.reading && (
                    <div className="absolute inset-0 w-1.5 h-1.5 rounded-full animate-ping"
                      style={{ background: 'hsl(var(--accent))' }} />
                  )}
                </div>
                <span className="text-text-2">{p.name}</span>
                {samebook && p.progress != null && (
                  <span className="text-accent font-medium">{Math.round(p.progress * 100)}%</span>
                )}
                {!p.reading && <span className="text-text-3">· paused</span>}
              </div>
            );
          })}
        </div>
      )}

      {/* Audiobook-style scrubber: keep clickable even when controls are hidden
          so tapping the scrubber area while playing works without having to
          first move the mouse. Footer keeps pointer-events-none when hidden. */}
      <div className={`absolute bottom-28 left-0 right-0 px-6 transition-opacity duration-300 z-50 ${showControls || lyricsOpen ? 'opacity-100' : 'opacity-0'}`}>
        {lyricsOpen ? (
          <BookScrubber chapters={sortedChapters} totalWords={doc.wordCount} wordIndex={wordIndex} wpm={settings.wpm} onSeek={seekToWord} />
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
            <Slider value={[sliderWpm]} min={100} max={1200} step={10}
              onValueChange={([v]) => { setSliderWpm(v); setSettings({ wpm: v }); }}
              className="w-44" />
            <span className="font-mono text-sm text-text-1 w-11 text-right tabular-nums">{sliderWpm}</span>
          </div>
          <div className="w-px h-5 bg-foreground/[0.10]" />
          <ReaderSettingsPanel onOpenChange={(o) => { if (o && player.playing) player.pause(); }} />
          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost" size="icon"
              onClick={() => setSettings({ voiceover: !settings.voiceover })}
              title={settings.voiceover ? 'Disable voiceover' : 'Enable voiceover'}
              className={settings.voiceover ? 'text-accent' : 'text-text-2 hover:text-text-1'}>
              {settings.voiceover ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </Button>
            {settings.voiceover && (
              <Slider
                value={[sliderVolume]} min={0} max={1} step={0.05}
                onValueChange={([v]) => { setSliderVolume(v); setSettings({ voiceVolume: v }); }}
                className="w-20"
              />
            )}
          </div>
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
          chapters={sortedChapters}
          chunkSize={settings.chunkSize}
          currentChapter={currentChapter}
          wordIndex={wordIndex}
          totalWords={doc.wordCount}
          documentId={doc.id}
          documentTitle={doc.title}
          wpm={settings.wpm}
          onSeekChunk={seekChunk}
          onSeekWord={seekToWord}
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
