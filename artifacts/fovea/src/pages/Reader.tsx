import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useDrag } from '@use-gesture/react';
import { useStore, fontSizePx, fontFamilyClass, type Document } from '@/lib/store';
import {
  tokenize, chunkTokens, sentenceIndexes, chunkIndexForStart, weightPrefix, secondsBetween, fmtDuration,
} from '@/lib/rsvp';
import { WordDisplay, useRsvpPlayer } from '@/components/rsvp/WordDisplay';
import { useWakeLock } from '@/hooks/use-pwa';
import { useAuth } from '@/hooks/use-auth';
import { cloud } from '@/lib/cloud';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import {
  Play, Pause, X, RotateCcw, RotateCw, Volume2, VolumeX, MoreHorizontal, SkipForward, Repeat, AlignLeft,
  Minus, Plus, ListOrdered, SlidersHorizontal, ChevronsLeft, ChevronsRight, Focus, Undo2, Loader2, BookX,
} from 'lucide-react';
import { ChapterScrubber } from '@/components/ChapterScrubber';
import { BookScrubber } from '@/components/BookScrubber';
import { LyricsView } from '@/components/LyricsView';
import { useWordSpeaker, useSentenceSpeaker, cancelSpeech, ttsSupported } from '@/hooks/use-tts';
import { useAmbient, unlockAmbientAudio } from '@/lib/ambient';
import { SessionEndCard } from '@/components/SessionEndCard';
import { ReaderSettingsPanel, readerIconBtn } from '@/components/ReaderSettingsPanel';
import { ChapterDrawer, nextQueuedChapter } from '@/components/ChapterDrawer';
import { ChapterCompleteScreen, BookCompleteScreen } from '@/components/ChapterCompleteScreen';
import { chaptersCloud, chapterLabel, useChaptersStore, type Chapter } from '@/lib/chaptersCloud';
import { useRoomChannel } from '@/hooks/use-room-channel';
import { currentStreak, hasReadToday } from '@/lib/streak';
import { Confetti } from '@/components/Confetti';
import { toast } from 'sonner';

const EMPTY_CHAPTERS: Chapter[] = [];
const WPM_MIN = 100;
const WPM_MAX = 1200;
const WPM_STEP = 25;
const SAVE_EVERY_MS = 3000;
const HIDE_CONTROLS_MS = 2200;
/** Elements whose taps must not toggle playback. */
const NO_TAP_SELECTOR = 'button, a, input, select, textarea, label, [role="slider"], [role="button"], [data-no-tap]';
/** Focus targets that own Space / arrow keys. */
const KEY_OWNER_SELECTOR =
  'input, textarea, select, button, a[href], [role="slider"], [role="menuitem"], [role="switch"], [role="tab"], [role="checkbox"], [role="button"]';

const clampWpm = (v: number) => Math.max(WPM_MIN, Math.min(WPM_MAX, Math.round(v)));

/** Chapter containing word position `w` (chapters sorted by startPosition). */
function chapterAt(chapters: Chapter[], w: number): Chapter | null {
  for (let i = chapters.length - 1; i >= 0; i--) {
    if (w >= chapters[i].startPosition) return chapters[i];
  }
  return null;
}

function useMediaQuery(query: string) {
  const get = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false);
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia(query);
    const on = () => setMatches(mq.matches);
    on();
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, [query]);
  return matches;
}

// ─────────────────────────────────────────────────────────────────────────────
// Route wrapper: waits for the library, then mounts a session keyed on doc id so
// navigating /read/a → /read/b never reuses a's player state.
// ─────────────────────────────────────────────────────────────────────────────
export default function Reader() {
  const { id } = useParams();
  const navigate = useNavigate();
  const doc = useStore(s => s.documents.find(d => d.id === id));
  const libraryLoaded = useStore(s => s.libraryLoaded);

  if (!doc) {
    return <ReaderStatus loading={!libraryLoaded} onBack={() => navigate('/library')} />;
  }
  return <ReaderSession key={doc.id} doc={doc} />;
}

function ReaderStatus({ loading, onBack }: { loading: boolean; onBack: () => void }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!loading) return;
    const t = window.setTimeout(() => setSlow(true), 8000);
    return () => window.clearTimeout(t);
  }, [loading]);

  return (
    <div className="fixed inset-0 bg-background grid place-items-center px-6 safe-top safe-bottom safe-x" style={{ height: '100dvh' }}>
      {loading ? (
        <div className="text-center" role="status" aria-live="polite">
          <Loader2 className="w-5 h-5 mx-auto mb-4 animate-spin text-text-3" />
          <div className="font-mono text-[11px] tracking-[0.24em] uppercase text-text-2">Opening your book…</div>
          {slow && (
            <button onClick={onBack} className="mt-6 text-[13px] text-text-2 underline underline-offset-4 hover:text-text-1">
              Back to library
            </button>
          )}
        </div>
      ) : (
        <div className="text-center max-w-sm">
          <BookX className="w-6 h-6 mx-auto mb-5 text-text-3" />
          <div className="font-mono text-[11px] tracking-[0.24em] uppercase text-text-3 mb-3">Not found</div>
          <h1 className="font-display text-2xl sm:text-3xl text-text-1 font-medium m-0" style={{ letterSpacing: '-0.02em' }}>
            This document isn't in your library
          </h1>
          <p className="text-text-2 text-sm mt-3">It may have been deleted, or the link belongs to another account.</p>
          <Button onClick={onBack} className="mt-7 rounded-full h-11 px-6">Back to library</Button>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Reading session
// ─────────────────────────────────────────────────────────────────────────────
function ReaderSession({ doc }: { doc: Document }) {
  const [searchParams] = useSearchParams();
  const roomCode = searchParams.get('room')?.toUpperCase() ?? null;
  const navigate = useNavigate();
  const { user } = useAuth();
  const settings = useStore(s => s.settings);
  const setSettings = useStore(s => s.setSettings);
  const docId = doc.id;
  const isSmall = useMediaQuery('(max-width: 639px)');

  // Latest values for timers / unmount / event handlers (avoid stale closures).
  const docRef = useRef(doc);
  docRef.current = doc;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const userRef = useRef(user);
  userRef.current = user;

  // ── UI state ──────────────────────────────────────────────────────────────
  const [focusMode, setFocusMode] = useState(false);
  const [showControls, setShowControls] = useState(true);
  const [moreOpen, setMoreOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [confettiActive, setConfettiActive] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);
  const [chapterDone, setChapterDone] = useState<{ chapter: Chapter; wordsRead: number; secondsTaken: number } | null>(null);
  const [bookDone, setBookDone] = useState(false);

  // ── Tokens ────────────────────────────────────────────────────────────────
  const rawTokens = useMemo(() => tokenize(doc.text), [doc.text]);
  const totalWords = rawTokens.length;
  const totalWordsRef = useRef(totalWords);
  totalWordsRef.current = totalWords;
  const prefix = useMemo(() => weightPrefix(rawTokens), [rawTokens]);
  const chunkSize = settings.chunkSize;
  const tokens = useMemo(() => chunkTokens(rawTokens, chunkSize), [rawTokens, chunkSize]);
  const tokensRef = useRef(tokens);
  tokensRef.current = tokens;
  const isEmpty = tokens.length === 0;

  const [initialIndex] = useState(() =>
    Math.max(0, Math.min(Math.floor((doc.position || 0) / chunkSize), Math.max(0, tokens.length - 1))));

  const externalDrive = settings.voiceover && settings.voiceMode === 'sentence' && ttsSupported;
  const player = useRsvpPlayer({
    tokens,
    initialIndex,
    wpm: settings.wpm,
    speedRamp: settings.speedRamp,
    externalDrive, // speech drives the index in sentence mode
  });
  const playerRef = useRef(player);
  playerRef.current = player;

  /** Chunk size the player's index is currently expressed in. */
  const chunkRef = useRef(chunkSize);
  const wordIndex = Math.min(totalWords, player.index * chunkSize);
  const atEnd = !isEmpty && player.index >= tokens.length;
  const progress = totalWords ? (wordIndex / totalWords) * 100 : 0;

  // ── Chapters ──────────────────────────────────────────────────────────────
  const chaptersForDoc = useChaptersStore(s => s.byDoc[docId]);
  const chapters = chaptersForDoc ?? EMPTY_CHAPTERS;
  const setChapters = useChaptersStore(s => s.set);
  useEffect(() => {
    if (useChaptersStore.getState().byDoc[docId]?.length) return;
    chaptersCloud.load(docId).then(rows => { if (rows.length) setChapters(docId, rows); }).catch(() => {});
  }, [docId, setChapters]);

  // Always work from a position-sorted copy: cloud order isn't guaranteed.
  const sortedChapters = useMemo(
    () => chapters.slice().sort((a, b) => a.startPosition - b.startPosition),
    [chapters],
  );
  const sortedChaptersRef = useRef(sortedChapters);
  sortedChaptersRef.current = sortedChapters;
  const chapterIdsKey = useMemo(() => sortedChapters.map(c => c.id).join('|'), [sortedChapters]);
  const currentChapter = useMemo(() => chapterAt(sortedChapters, wordIndex), [sortedChapters, wordIndex]);

  // One-time repair: re-anchor chapters to the real in-book headings. Older
  // imports often stored table-of-contents entries as tiny chapters. This is a
  // heuristic, so it only rewrites positions — it never deletes chapters.
  const reanchorTriedRef = useRef(false);
  useEffect(() => {
    if (chapters.length === 0 || reanchorTriedRef.current) return;
    if (chapters.some(c => c.detectionMethod === 'pdf_split' || c.detectionMethod === 'single')) return;
    const sorted = chapters.slice().sort((a, b) => a.startPosition - b.startPosition);
    const tinyThreshold = Math.max(1, Math.min(8, Math.floor(sorted.length * 0.25)));
    const looksBroken =
      sorted[0].startPosition !== 0 ||
      sorted.some(c => c.startPosition > totalWords) ||
      (sorted.length >= 4 && sorted.filter(c => c.wordCount < 25).length >= tinyThreshold);
    if (!looksBroken) return;
    reanchorTriedRef.current = true;
    const text = docRef.current.text;
    import('@/lib/chapterAnchor').then(({ reanchorChapters }) => {
      const anchored = reanchorChapters(
        sorted.map(c => ({ id: c.id, title: c.title, startPosition: c.startPosition })),
        text,
      );
      if (anchored.length === 0) return;
      const byId = new Map(sorted.map(c => [c.id, c]));
      const repaired: Chapter[] = anchored.map((a, i) => {
        const source = (a.id ? byId.get(a.id) : undefined) ?? sorted[i] ?? sorted[0];
        const start = a.startPosition;
        const end = i + 1 < anchored.length ? anchored[i + 1].startPosition : totalWords;
        return { ...source, title: a.title, chapterNumber: i + 1, queueOrder: i, startPosition: start, endPosition: end, wordCount: Math.max(0, end - start) };
      });
      setChapters(docId, repaired);
      // Persist the repaired positions quietly. Chapters the heuristic dropped
      // are left untouched in the cloud (no deletes from a heuristic).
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
    }).catch(() => {});
  }, [docId, chapters, totalWords, setChapters]);

  // ── Chunk-size changes: keep the same word on screen ────────────────────────
  const tickRef = useRef<{ idx: number; chunk: number; at: number } | null>(null);
  useLayoutEffect(() => {
    const prev = chunkRef.current;
    if (prev === chunkSize) return;
    chunkRef.current = chunkSize;
    const word = playerRef.current.index * prev;
    playerRef.current.seek(Math.floor(word / chunkSize));
    tickRef.current = null;
  }, [chunkSize]);

  // ── Position persistence: throttled + flushed on exit / hide ────────────────
  const lastSaveRef = useRef({ at: 0, pos: initialIndex * chunkSize });
  const savePosition = useCallback(() => {
    const d = docRef.current;
    const pos = Math.min(totalWordsRef.current, playerRef.current.index * chunkRef.current);
    lastSaveRef.current.at = Date.now();
    if (pos === lastSaveRef.current.pos) return;
    lastSaveRef.current.pos = pos;
    useStore.getState().updatePosition(d.id, pos);
    cloud.updatePosition(d.id, pos).catch(() => {});
  }, []);
  useEffect(() => {
    const since = Date.now() - lastSaveRef.current.at;
    if (since >= SAVE_EVERY_MS) { savePosition(); return; }
    const t = window.setTimeout(savePosition, SAVE_EVERY_MS - since);
    return () => window.clearTimeout(t);
  }, [player.index, chunkSize, savePosition]);

  // ── Reading-session accounting ─────────────────────────────────────────────
  // Only natural forward playback counts (not seeks / skips), tracked per tick.
  const sessionRef = useRef({ pendingWords: 0, pendingMs: 0, startedAt: 0, totalWords: 0, totalMs: 0 });
  const flushSession = useCallback(() => {
    const s = sessionRef.current;
    if (s.pendingWords <= 5) return;
    const endedAt = Date.now();
    const sess = {
      documentId: docRef.current.id,
      startedAt: s.startedAt || endedAt - s.pendingMs,
      endedAt,
      wordsRead: s.pendingWords,
      wpm: settingsRef.current.wpm,
    };
    s.pendingWords = 0;
    s.pendingMs = 0;
    s.startedAt = 0;
    useStore.getState().recordSession(sess);
    const u = userRef.current;
    if (u) cloud.recordSession(u.id, sess).catch(() => {});
  }, []);

  // Flush on unmount (Close, Esc, route change) using refs, not stale closures.
  useEffect(() => () => {
    savePosition();
    flushSession();
    cancelSpeech();
  }, [savePosition, flushSession]);

  // Flush when the page is hidden / closed (iOS often never unmounts).
  useEffect(() => {
    const onHide = () => { savePosition(); flushSession(); };
    const onVisibility = () => {
      if (document.visibilityState !== 'hidden') return;
      if (!settingsRef.current.voiceover) playerRef.current.pause();
      onHide();
    };
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [savePosition, flushSession]);

  // ── Chapter completion (natural playback crossing a boundary) ──────────────
  const chapterAccRef = useRef<{ id: string | null; words: number; ms: number }>({ id: null, words: 0, ms: 0 });
  useEffect(() => {
    // Only reset when the SET of chapters changes, not on status patches.
    chapterAccRef.current = { id: null, words: 0, ms: 0 };
  }, [chapterIdsKey]);

  const completeChapter = useCallback((ch: Chapter, acc: { words: number; ms: number }, bookEnd: boolean) => {
    const completedAt = Date.now();
    chaptersCloud.update(ch.id, { status: 'completed', completedAt }).catch(() => {});
    useChaptersStore.getState().patch(docRef.current.id, ch.id, { status: 'completed', completedAt });
    const u = userRef.current;
    if (u) {
      chaptersCloud.recordSession({
        chapterId: ch.id, userId: u.id,
        startedAt: completedAt - acc.ms, endedAt: completedAt,
        wordsRead: acc.words, avgWpm: settingsRef.current.wpm, completionPercentage: 100,
      }).catch(() => {});
    }
    if (bookEnd) {
      setBookDone(true);
    } else {
      playerRef.current.pause();
      setChapterDone({ chapter: ch, wordsRead: acc.words, secondsTaken: Math.round(acc.ms / 1000) });
    }
  }, []);

  useEffect(() => {
    const now = Date.now();
    const idx = player.index;
    const chunk = chunkRef.current;
    const prev = tickRef.current;
    tickRef.current = { idx, chunk, at: now };
    if (!prev || !player.playing || prev.chunk !== chunk) return;
    const delta = idx - prev.idx;
    // Speech can advance a few tokens per boundary event; the timer advances one.
    const maxNatural = externalDrive ? 60 : 2;
    if (delta <= 0 || delta > maxNatural) return;
    const total = totalWordsRef.current;
    const prevWord = Math.min(total, prev.idx * chunk);
    const curWord = Math.min(total, idx * chunk);
    const words = Math.max(0, curWord - prevWord);
    const ms = Math.min(5000, now - prev.at);

    const s = sessionRef.current;
    if (s.pendingWords === 0) s.startedAt = prev.at;
    s.pendingWords += words; s.pendingMs += ms;
    s.totalWords += words; s.totalMs += ms;

    const chs = sortedChaptersRef.current;
    if (chs.length === 0) return;
    const prevCh = chapterAt(chs, prevWord);
    if (!prevCh) return;
    const acc = chapterAccRef.current;
    if (acc.id === prevCh.id) { acc.words += words; acc.ms += ms; }
    else chapterAccRef.current = { id: prevCh.id, words, ms };

    const finished = { words: chapterAccRef.current.words, ms: chapterAccRef.current.ms };
    if (idx >= tokensRef.current.length) {
      // End of book: the last chapter is complete too.
      chapterAccRef.current = { id: null, words: 0, ms: 0 };
      completeChapter(chs[chs.length - 1], finished, true);
      return;
    }
    const curCh = chapterAt(chs, curWord);
    if (curCh && curCh.id !== prevCh.id) {
      chapterAccRef.current = { id: curCh.id, words: 0, ms: 0 };
      completeChapter(prevCh, finished, false);
    }
  }, [player.index, player.playing, externalDrive, completeChapter]);

  useEffect(() => { if (player.playing) setHasStarted(true); }, [player.playing]);

  // ── Navigation helpers ─────────────────────────────────────────────────────
  const exit = useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else navigate('/library');
  }, [navigate]);

  /** Seek to an arbitrary word; never lands before the start of its chapter. */
  const seekToWord = useCallback((w: number) => {
    const chunk = chunkRef.current;
    let idx = Math.floor(Math.max(0, w) / chunk);
    const ch = chapterAt(sortedChaptersRef.current, w);
    if (ch && idx * chunk < ch.startPosition) idx = chunkIndexForStart(ch.startPosition, chunk);
    playerRef.current.seek(idx);
  }, []);
  const seekToChapterStart = useCallback((c: Chapter) => {
    playerRef.current.seek(chunkIndexForStart(c.startPosition, chunkRef.current));
  }, []);
  const seekChunk = useCallback((chunkIdx: number) => playerRef.current.seek(chunkIdx), []);

  /** Skip ~10 seconds of reading time (weight-aware, chunk-aware). */
  const skipSeconds = useCallback((dir: 1 | -1) => {
    const p = playerRef.current;
    const toks = tokensRef.current;
    const budget = (10 * settingsRef.current.wpm) / 60; // word units in 10 s
    let i = Math.min(p.index, toks.length);
    let acc = 0;
    if (dir > 0) { while (i < toks.length && acc < budget) { acc += toks[i].weight; i++; } }
    else { while (i > 0 && acc < budget) { i--; acc += toks[i].weight; } }
    p.seek(i);
  }, []);
  const rewind10s = useCallback(() => skipSeconds(-1), [skipSeconds]);
  const forward10s = useCallback(() => skipSeconds(1), [skipSeconds]);

  const sentBoundaries = useMemo(() => sentenceIndexes(tokens), [tokens]);
  const jumpSentence = useCallback((dir: 1 | -1) => {
    const cur = playerRef.current.index;
    if (dir === 1) {
      const next = sentBoundaries.find(i => i >= cur);
      playerRef.current.seek(next != null ? next + 1 : tokensRef.current.length);
    } else {
      let prev: number | undefined;
      for (let k = sentBoundaries.length - 1; k >= 0; k--) { if (sentBoundaries[k] < cur - 1) { prev = sentBoundaries[k]; break; } }
      playerRef.current.seek(prev != null ? prev + 1 : 0);
    }
  }, [sentBoundaries]);

  const setWpm = useCallback((v: number) => setSettings({ wpm: clampWpm(v) }), [setSettings]);
  const stepWpm = useCallback((dir: 1 | -1) => {
    const w = settingsRef.current.wpm;
    const next = dir > 0 ? Math.floor(w / WPM_STEP) * WPM_STEP + WPM_STEP : Math.ceil(w / WPM_STEP) * WPM_STEP - WPM_STEP;
    setWpm(next);
  }, [setWpm]);

  const openSettings = useCallback((open: boolean) => {
    if (open) playerRef.current.pause();
    setSettingsOpen(open);
  }, []);
  const toggleVoice = useCallback(() => {
    unlockAmbientAudio();
    setSettings({ voiceover: !settingsRef.current.voiceover });
  }, [setSettings]);

  const togglePlay = useCallback(() => {
    unlockAmbientAudio();
    playerRef.current.toggle();
  }, []);

  const restartChapter = useCallback(() => {
    const ch = chapterAt(sortedChaptersRef.current, Math.min(totalWordsRef.current, playerRef.current.index * chunkRef.current));
    if (ch) seekToChapterStart(ch);
  }, [seekToChapterStart]);

  const skipChapter = useCallback(() => {
    const chs = sortedChaptersRef.current;
    const ch = chapterAt(chs, Math.min(totalWordsRef.current, playerRef.current.index * chunkRef.current));
    if (!ch) return;
    chaptersCloud.update(ch.id, { status: 'skipped' }).catch(() => {});
    useChaptersStore.getState().patch(docRef.current.id, ch.id, { status: 'skipped' });
    const next = nextQueuedChapter(chs, ch.id);
    if (next) seekToChapterStart(next);
    else toast('No more chapters in your queue');
  }, [seekToChapterStart]);

  // ── Overlay bookkeeping (Esc order, key guards, auto-hide) ─────────────────
  const overlays = { settingsOpen, drawerOpen, moreOpen, lyricsOpen, chapterDone: !!chapterDone, bookDone };
  const overlaysRef = useRef(overlays);
  overlaysRef.current = overlays;
  const exitRef = useRef(exit);
  exitRef.current = exit;

  // ── Controls auto-hide ─────────────────────────────────────────────────────
  const hideTimerRef = useRef<number | null>(null);
  const pointerOverBarRef = useRef(false);
  const armHide = useCallback(() => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      const o = overlaysRef.current;
      if (!playerRef.current.playing || pointerOverBarRef.current || o.settingsOpen || o.drawerOpen || o.moreOpen) return;
      setShowControls(false);
    }, HIDE_CONTROLS_MS);
  }, []);
  const revealControls = useCallback(() => {
    setShowControls(true);
    if (playerRef.current.playing) armHide();
  }, [armHide]);
  useEffect(() => {
    if (player.playing) armHide();
    else {
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      setShowControls(true);
    }
  }, [player.playing, settingsOpen, drawerOpen, moreOpen, armHide]);
  useEffect(() => () => { if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current); }, []);

  // ── Keyboard ───────────────────────────────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const o = overlaysRef.current;
      if (e.key === 'Escape') {
        // Close the top-most layer first; only exit when nothing is open.
        if (o.settingsOpen) setSettingsOpen(false);
        else if (o.drawerOpen) setDrawerOpen(false);
        else if (o.moreOpen) setMoreOpen(false);
        else if (o.chapterDone) setChapterDone(null);
        else if (o.bookDone) setBookDone(false);
        else if (o.lyricsOpen) setLyricsOpen(false);
        else exitRef.current();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || t.closest?.(KEY_OWNER_SELECTOR))) return;
      const blocked = o.settingsOpen || o.drawerOpen || o.moreOpen || o.chapterDone || o.bookDone ||
        !!document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]');
      if (blocked) return;
      unlockAmbientAudio();
      switch (e.code) {
        case 'Space': e.preventDefault(); playerRef.current.toggle(); break;
        case 'ArrowUp': e.preventDefault(); setWpm(settingsRef.current.wpm * 1.1); break;
        case 'ArrowDown': e.preventDefault(); setWpm(settingsRef.current.wpm * 0.9); break;
        case 'ArrowLeft': e.preventDefault(); if (!playerRef.current.playing) playerRef.current.step(-1); else rewind10s(); break;
        case 'ArrowRight': e.preventDefault(); if (!playerRef.current.playing) playerRef.current.step(1); else forward10s(); break;
        case 'KeyR': rewind10s(); break;
        case 'KeyF': setFocusMode(f => !f); break;
        case 'KeyC': setDrawerOpen(true); break;
        case 'KeyT': setLyricsOpen(l => !l); break;
        case 'BracketRight': jumpSentence(1); break;
        case 'BracketLeft': jumpSentence(-1); break;
        default: return;
      }
      revealControls();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rewind10s, forward10s, setWpm, jumpSentence, revealControls]);

  // Wake lock during active reading
  useWakeLock(player.playing);

  // Ambient sound (auto-ducked under voiceover); resumed on play for iOS.
  useAmbient(settings.ambient, settings.ambientVolume, settings.voiceover && player.playing, player.playing);

  // ── Cached AI artifacts ────────────────────────────────────────────────────
  const [aiCache, setAiCache] = useState<{ summary?: string; quiz?: any }>({});
  const [aiCacheReady, setAiCacheReady] = useState(false);
  useEffect(() => {
    let alive = true;
    cloud.getAiCache(docId)
      .then(c => { if (alive) setAiCache(prev => ({ summary: prev.summary ?? c.summary, quiz: prev.quiz ?? c.quiz })); })
      .catch(() => {})
      .finally(() => { if (alive) setAiCacheReady(true); });
    return () => { alive = false; };
  }, [docId]);
  const onSummary = useCallback((summary: string) => setAiCache(c => ({ ...c, summary })), []);
  const onQuiz = useCallback((quiz: any) => setAiCache(c => ({ ...c, quiz })), []);

  // ── TTS voiceover ──────────────────────────────────────────────────────────
  const ttsOpts = useMemo(() => ({
    voiceURI: settings.voiceURI,
    pitch: settings.voicePitch,
    volume: settings.voiceVolume,
    rateBoost: settings.voiceRateBoost,
    mode: settings.voiceMode,
  }), [settings.voiceURI, settings.voicePitch, settings.voiceVolume, settings.voiceRateBoost, settings.voiceMode]);
  const { speak: speakWord, reset: resetWordSpeaker } = useWordSpeaker(ttsOpts, settings.wpm);
  const speakSentence = useSentenceSpeaker(ttsOpts, settings.wpm);
  const lastSentenceStart = useRef(-1);
  const ttsCancelRef = useRef<(() => void) | null>(null);
  const ttsGenRef = useRef(0);

  // Word mode: speak each token as it shows (keyed on index, so repeats speak).
  useEffect(() => {
    if (!settings.voiceover || !player.playing || settings.voiceMode !== 'word') return;
    const tok = tokens[player.index];
    if (tok) speakWord(tok.word, player.index);
  }, [player.index, player.playing, settings.voiceover, settings.voiceMode, tokens, speakWord]);

  // Sentence mode: speech is the clock. Boundary events move the visual index
  // so the shown word matches the spoken one; a fallback timer in the speaker
  // guarantees progress when an engine never fires end/boundary events.
  useEffect(() => {
    if (!externalDrive || !player.playing) return;
    if (player.index >= tokens.length) return;
    // Binary search: last boundary < index → sentence start
    let lo = 0, hi = sentBoundaries.length - 1, start = 0;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (sentBoundaries[mid] < player.index) { start = sentBoundaries[mid] + 1; lo = mid + 1; }
      else hi = mid - 1;
    }
    if (start === lastSentenceStart.current) return;
    lastSentenceStart.current = start;
    // Binary search: first boundary >= index → sentence end
    lo = 0; hi = sentBoundaries.length - 1;
    let end = tokens.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (sentBoundaries[mid] >= player.index) { end = sentBoundaries[mid]; hi = mid - 1; }
      else lo = mid + 1;
    }
    const sliceTokens = tokens.slice(start, end + 1);
    const sentence = sliceTokens.map(t => t.word).join(' ');
    const sentenceEnd = end;
    if (!sentence.trim()) { playerRef.current.seek(sentenceEnd + 1); return; }

    // Cumulative char offsets map onboundary → token index.
    const offsets: number[] = [];
    let acc = 0;
    for (const t of sliceTokens) { offsets.push(acc); acc += t.word.length + 1; }
    const wordCount = sliceTokens.reduce((n, t) => n + (t.words ?? 1), 0);

    if (ttsCancelRef.current) ttsCancelRef.current();
    const gen = ++ttsGenRef.current; // generation tag: stale callbacks are no-ops
    ttsCancelRef.current = speakSentence(
      sentence,
      (charIndex) => {
        if (ttsGenRef.current !== gen) return;
        let idx = 0;
        for (let i = 0; i < offsets.length; i++) {
          if (offsets[i] <= charIndex) idx = i; else break;
        }
        const target = start + idx;
        if (target > playerRef.current.index) playerRef.current.seek(target);
      },
      () => {
        if (ttsGenRef.current !== gen) return;
        if (playerRef.current.index <= sentenceEnd) playerRef.current.seek(sentenceEnd + 1);
      },
      wordCount,
    );
  }, [player.index, player.playing, externalDrive, sentBoundaries, tokens, speakSentence]);

  // Stop speech on pause / voiceover off / mode change.
  useEffect(() => {
    if (!player.playing || !settings.voiceover) {
      ttsGenRef.current++; // invalidate pending callbacks before cancelling
      ttsCancelRef.current?.();
      cancelSpeech();
      ttsCancelRef.current = null;
      lastSentenceStart.current = -1;
      resetWordSpeaker();
    }
  }, [player.playing, settings.voiceover, resetWordSpeaker]);
  useEffect(() => {
    ttsGenRef.current++;
    ttsCancelRef.current?.();
    ttsCancelRef.current = null;
    lastSentenceStart.current = -1;
  }, [settings.voiceMode]);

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

  // Broadcast play/pause transitions immediately; progress at most every 5 s.
  const lastRoomTrackRef = useRef({ playing: false, at: 0 });
  useEffect(() => {
    if (!roomCode) return;
    const now = Date.now();
    const pct = Math.min(1, wordIndex / Math.max(1, totalWords));
    if (player.playing !== lastRoomTrackRef.current.playing || now - lastRoomTrackRef.current.at > 5000) {
      lastRoomTrackRef.current = { playing: player.playing, at: now };
      trackRoom({ reading: player.playing, doc_id: docId, doc_title: docRef.current.title, progress: pct });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player.playing, Math.floor(wordIndex / 200)]);

  // Notify when a partner starts reading the same book
  const prevPartnerReadingRef = useRef<Record<string, boolean>>({});
  useEffect(() => {
    roomPartners.forEach(m => {
      const was = prevPartnerReadingRef.current[m.user_id];
      if (was === false && m.reading && m.doc_id === docId) {
        toast(`📖 ${m.name} is reading this book with you`, { duration: 3500 });
      }
      prevPartnerReadingRef.current[m.user_id] = m.reading;
    });
  }, [roomPartners, docId]);

  // ── Streak celebration (first meaningful read of the local day) ────────────
  const streakShownRef = useRef(false);
  useEffect(() => {
    if (!player.playing || streakShownRef.current) return;
    if (sessionRef.current.totalWords < 80) return;
    streakShownRef.current = true;
    const st = useStore.getState().streak;
    if (hasReadToday(st)) return;
    const newCount = currentStreak(st) + 1;
    const milestones = [7, 14, 30, 60, 100, 365];
    if (milestones.includes(newCount)) {
      setConfettiActive(true);
      window.setTimeout(() => setConfettiActive(false), 4500);
    }
    if (newCount > 1) {
      toast.custom(() => (
        <div className="flex items-center gap-3 px-4 py-3 rounded-2xl border border-hairline-2"
          style={{ background: 'hsl(var(--surface))', boxShadow: 'var(--shadow-soft)' }}>
          <span className="text-xl">🔥</span>
          <div>
            <div className="font-display font-medium text-text-1">
              {milestones.includes(newCount) ? `${newCount}-day streak!` : `${newCount} days in a row`}
            </div>
            <div className="text-[12px] text-text-2">
              {milestones.includes(newCount) ? 'Keep the momentum going.' : 'Streak secured for today.'}
            </div>
          </div>
        </div>
      ), { duration: milestones.includes(newCount) ? 5000 : 3500 });
    }
  }, [player.playing, player.index]);

  // ── Touch / click gestures on the reading surface ──────────────────────────
  // The pointerdown target is recorded separately: pointer capture can retarget
  // the final pointerup, and the tap guard must see where the finger landed.
  const downTargetRef = useRef<Element | null>(null);
  const bind = useDrag(({ swipe: [sx, sy], tap, touches, event }) => {
    if (touches > 1) return;
    const target = (downTargetRef.current ?? (event?.target as Element | null));
    // Taps on real controls (Start, Resume, scrubbers…) must not toggle playback.
    if (target?.closest?.(NO_TAP_SELECTOR)) return;
    if (tap) {
      if (tokensRef.current.length === 0) return;
      if (playerRef.current.index >= tokensRef.current.length) return;
      togglePlay();
      return;
    }
    if (sx === -1) rewind10s();
    else if (sx === 1) jumpSentence(1);
    else if (sy === -1) stepWpm(1);
    else if (sy === 1) stepWpm(-1);
  }, { filterTaps: true, swipe: { distance: 40, velocity: 0.2 } });

  // ── Derived display values ─────────────────────────────────────────────────
  const secondsLeft = secondsBetween(prefix, wordIndex, totalWords, settings.wpm);
  const controlsVisible = showControls || lyricsOpen;
  const headerVisible = controlsVisible && !focusMode;
  const showStart = !player.playing && !hasStarted && player.index === 0 && !isEmpty;
  const showResume = !player.playing && !hasStarted && player.index > 0 && !atEnd;
  const showPaused = !player.playing && hasStarted && !atEnd && !isEmpty;

  const iconIdle = 'text-text-2 hover:text-text-1 hover:bg-foreground/[0.06]';
  const iconActive = 'text-accent bg-accent/10';
  // Blur mouse-clicked buttons so Space keeps controlling playback afterwards.
  const blurAfterMouse = (e: React.MouseEvent<HTMLElement>) => { if (e.detail > 0) e.currentTarget.blur(); };

  return (
    <div
      className="fixed inset-0 flex flex-col bg-background text-text-1 overflow-hidden safe-x"
      style={{ height: '100dvh' }}
      onMouseMove={revealControls}
      onPointerDown={() => { revealControls(); unlockAmbientAudio(); }}>
      <Confetti active={confettiActive} />

      {/* Soft spotlight */}
      <div aria-hidden className="absolute inset-0 pointer-events-none"
        style={{ background: 'radial-gradient(60% 40% at 50% 50%, hsl(var(--foreground) / 0.025) 0%, transparent 60%)' }} />

      {/* Top progress line */}
      <div aria-hidden className="absolute top-0 left-0 right-0 h-0.5 bg-foreground/[0.05] z-40">
        <div className="h-full transition-[width] duration-150"
          style={{ width: `${progress}%`, background: 'hsl(var(--accent) / 0.85)' }} />
      </div>

      {/* Header: close · title · spacer */}
      <header className={`shrink-0 relative z-30 safe-top transition-opacity duration-300 ${headerVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
        <div className="grid grid-cols-[2.5rem_minmax(0,1fr)_2.5rem] sm:grid-cols-[6.5rem_minmax(0,1fr)_6.5rem] items-center gap-3 px-3 sm:px-6 pt-3 pb-2">
          <button
            onClick={exit}
            title="Close (Esc)"
            aria-label="Close reader"
            className="inline-flex items-center justify-center gap-2 h-10 w-10 sm:w-auto sm:px-4 rounded-full border border-hairline-2 text-text-2 hover:text-text-1 transition-colors justify-self-start"
            style={{ background: 'hsl(var(--surface) / 0.7)' }}>
            <X className="w-4 h-4" />
            <span className="hidden sm:inline text-[13px]">Close</span>
          </button>
          <div className="min-w-0 text-center">
            <div className="font-display text-[15px] sm:text-[17px] font-medium text-text-1 truncate" style={{ letterSpacing: '-0.01em' }}>
              {doc.title}
            </div>
            {doc.author && <div className="text-[12px] text-text-3 truncate">{doc.author}</div>}
          </div>
          <div aria-hidden />
        </div>
      </header>

      {/* Reading surface (tap = play/pause, swipes = skip / speed) */}
      <main {...bind()} onPointerDownCapture={(e) => { downTargetRef.current = e.target as Element; }} className="reader-touch relative flex-1 min-h-0 flex flex-col items-center justify-center px-3 sm:px-8 pb-[min(16dvh,8rem)] overflow-hidden">
        <div className="relative w-full max-w-4xl">
          {/* Readout sits in normal flow above the word so nothing overlaps */}
          <div className={`h-5 mb-3 sm:mb-6 text-center font-mono text-[11px] sm:text-[12px] tracking-[0.18em] uppercase text-text-3 whitespace-nowrap transition-opacity duration-300 ${focusMode ? 'opacity-0' : 'opacity-100'}`}>
            <span className="text-text-2 tabular-nums">{settings.wpm}</span> wpm
            <span className="mx-2">·</span>
            <span className="tabular-nums">{Math.floor(progress)}%</span>
            {!isEmpty && !atEnd && (
              <span className="hidden sm:inline"><span className="mx-2">·</span>{fmtDuration(secondsLeft)} left</span>
            )}
          </div>

          {isEmpty ? (
            <div className="text-center py-6">
              <div className="font-display text-2xl sm:text-3xl text-text-1">This document is empty</div>
              <p className="text-text-2 text-sm mt-3">There's no readable text in it. Try importing it again.</p>
              <Button onClick={() => navigate('/library')} className="mt-6 rounded-full h-11 px-6">Back to library</Button>
            </div>
          ) : (
            <WordDisplay
              token={player.token}
              fontSizeClass={fontSizePx(settings.fontSize)}
              fontFamilyClass={fontFamilyClass(settings.fontFamily)}
              letterSpacing={settings.letterSpacing}
              highSpeed={settings.wpm >= 600}
            />
          )}

          {/* Paragraph-break cue: always rendered so the word never shifts */}
          <div aria-hidden
            className={`mx-auto mt-4 h-px w-32 origin-left ${player.showBreak ? 'animate-sweep' : 'opacity-0'}`}
            style={{ background: 'hsl(var(--accent) / 0.5)' }} />

          {/* Start / resume / paused prompts live below the word, out of flow */}
          <div className="absolute left-0 right-0 top-full mt-5 sm:mt-8 flex justify-center px-2">
            {showStart && (
              <div className="text-center space-y-4 animate-fade-in">
                <Button size="lg" onClick={togglePlay} className="rounded-full h-12 px-8 animate-pulse-glow"
                  style={{ background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>
                  <Play className="w-5 h-5 mr-2" /> Start reading
                </Button>
                <p className="text-text-3 text-[13px]">
                  <span className="[@media(hover:hover)]:hidden">Tap the word to play or pause</span>
                  <span className="hidden [@media(hover:hover)]:inline">
                    Press <kbd className="px-1.5 py-0.5 rounded bg-surface-2 text-[11px] font-mono text-text-2">Space</kbd> to play or pause
                  </span>
                </p>
              </div>
            )}

            {showResume && (
              <div className="text-center space-y-3 animate-fade-in max-w-md">
                <div className="font-mono text-[11px] tracking-[0.24em] uppercase text-text-3">Where you left off</div>
                <div className="text-text-2 text-sm truncate">
                  {currentChapter
                    ? <>Chapter {chapterLabel(currentChapter)} · {currentChapter.title}</>
                    : <>{Math.floor(progress)}% through</>}
                </div>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <Button size="lg" onClick={togglePlay} className="rounded-full h-12 px-7"
                    style={{ background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>
                    <Play className="w-5 h-5 mr-2" /> Resume
                  </Button>
                  <Button size="lg" variant="ghost" onClick={() => playerRef.current.seek(0)}
                    className="rounded-full h-12 px-5 text-text-2 hover:text-text-1">
                    Start over
                  </Button>
                </div>
              </div>
            )}

            {showPaused && (
              <div className="font-mono text-[11px] tracking-[0.22em] uppercase text-text-3 animate-fade-in">
                Paused · <span className="[@media(hover:hover)]:hidden">tap to resume</span>
                <span className="hidden [@media(hover:hover)]:inline">Space to resume</span>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Bottom: partners · scrubber · control bar. In flow, so it never covers the word. */}
      <div
        className={`shrink-0 relative z-50 safe-bottom transition-[opacity,transform] duration-300 ${controlsVisible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none'}`}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') pointerOverBarRef.current = true; }}
        onPointerLeave={() => { pointerOverBarRef.current = false; }}>
        <div className="px-3 sm:px-6 pt-1 pb-3 sm:pb-5 flex flex-col items-center gap-2 sm:gap-3">
          {roomCode && roomPartners.length > 0 && (
            <div className="flex flex-wrap justify-center gap-2">
              {roomPartners.map(p => {
                const samebook = p.doc_id === docId;
                return (
                  <div key={p.user_id}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full border border-hairline-2 backdrop-blur-md text-[11px] font-mono"
                    style={{ background: 'hsl(var(--surface) / 0.85)' }}>
                    <span className="relative w-1.5 h-1.5">
                      <span className="absolute inset-0 rounded-full"
                        style={{ background: p.reading ? 'hsl(var(--accent))' : 'hsl(var(--text-3))' }} />
                      {p.reading && <span className="absolute inset-0 rounded-full animate-ping" style={{ background: 'hsl(var(--accent))' }} />}
                    </span>
                    <span className="text-text-2">{p.name}</span>
                    {samebook && p.progress != null && <span className="text-accent font-medium">{Math.round(p.progress * 100)}%</span>}
                    {!p.reading && <span className="text-text-3">· paused</span>}
                  </div>
                );
              })}
            </div>
          )}

          {!isEmpty && !focusMode && (
            <div className="w-full px-1">
              {lyricsOpen || !currentChapter ? (
                <BookScrubber chapters={sortedChapters} totalWords={totalWords} wordIndex={wordIndex} wpm={settings.wpm} prefix={prefix} onSeek={seekToWord} />
              ) : (
                <ChapterScrubber chapter={currentChapter} wordIndex={wordIndex} wpm={settings.wpm} prefix={prefix} onSeek={seekToWord} />
              )}
            </div>
          )}

          {/* Control bar */}
          <div
            role="toolbar"
            aria-label="Reader controls"
            className="flex items-center gap-0.5 sm:gap-1 p-1.5 rounded-full border border-hairline-2 backdrop-blur-xl max-w-[calc(100vw-1.5rem)] whitespace-nowrap"
            style={{ background: 'hsl(var(--surface) / 0.85)', boxShadow: 'var(--shadow-soft)' }}>
            {/* Transport */}
            <button type="button" onClick={(e) => { rewind10s(); blurAfterMouse(e); }} disabled={isEmpty}
              title="Back 10 seconds (R)" aria-label="Back 10 seconds" className={`${readerIconBtn} ${iconIdle} relative`}>
              <RotateCcw className="w-[18px] h-[18px]" />
              <span aria-hidden className="absolute inset-0 grid place-items-center text-[7px] font-mono font-semibold pt-px">10</span>
            </button>
            <button type="button" onClick={(e) => { togglePlay(); blurAfterMouse(e); }} disabled={isEmpty || atEnd}
              title={player.playing ? 'Pause (Space)' : 'Play (Space)'} aria-label={player.playing ? 'Pause' : 'Play'}
              className="shrink-0 w-11 h-11 rounded-full grid place-items-center transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent/50 disabled:opacity-40"
              style={player.playing
                ? { background: 'hsl(var(--accent) / 0.14)', color: 'hsl(var(--accent))' }
                : { background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>
              {player.playing ? <Pause className="w-[18px] h-[18px]" /> : <Play className="w-[18px] h-[18px] ml-0.5" />}
            </button>
            <button type="button" onClick={(e) => { forward10s(); blurAfterMouse(e); }} disabled={isEmpty || atEnd}
              title="Forward 10 seconds" aria-label="Forward 10 seconds" className={`${readerIconBtn} ${iconIdle} relative`}>
              <RotateCw className="w-[18px] h-[18px]" />
              <span aria-hidden className="absolute inset-0 grid place-items-center text-[7px] font-mono font-semibold pt-px">10</span>
            </button>

            <div aria-hidden className="w-px h-6 mx-1 bg-foreground/[0.10] shrink-0" />

            {/* WPM: compact stepper below lg, slider on lg+ */}
            <div className="flex lg:hidden items-center" role="group" aria-label="Reading speed">
              <button type="button" onClick={(e) => { stepWpm(-1); blurAfterMouse(e); }} disabled={settings.wpm <= WPM_MIN}
                title="Slower" aria-label="Decrease speed" className={`${readerIconBtn} ${iconIdle}`}>
                <Minus className="w-4 h-4" />
              </button>
              <div className="w-11 text-center leading-none" aria-live="polite">
                <div className="font-mono text-[14px] text-text-1 tabular-nums">{settings.wpm}</div>
                <div className="font-mono text-[8px] tracking-[0.2em] text-text-3 mt-0.5">WPM</div>
              </div>
              <button type="button" onClick={(e) => { stepWpm(1); blurAfterMouse(e); }} disabled={settings.wpm >= WPM_MAX}
                title="Faster" aria-label="Increase speed" className={`${readerIconBtn} ${iconIdle}`}>
                <Plus className="w-4 h-4" />
              </button>
            </div>
            <div className="hidden lg:flex items-center gap-3 px-2">
              <span className="font-mono text-[10px] tracking-[0.2em] text-text-3">WPM</span>
              <Slider
                value={[settings.wpm]} min={WPM_MIN} max={WPM_MAX} step={10}
                aria-label="Reading speed (words per minute)"
                onValueChange={([v]) => setWpm(v)}
                onPointerUp={(e) => { if (e.pointerType === 'mouse') (document.activeElement as HTMLElement | null)?.blur?.(); }}
                className="w-36" />
              <span className="font-mono text-[14px] text-text-1 w-10 text-right tabular-nums">{settings.wpm}</span>
            </div>

            <div aria-hidden className="w-px h-6 mx-1 bg-foreground/[0.10] shrink-0" />

            {/* Secondary actions: inline from sm, otherwise in the More menu.
                These stay mounted when hidden: their panels render through
                portals, so the More menu can open them on phones. */}
            <div className="hidden sm:flex items-center gap-1">
              <ReaderSettingsPanel open={settingsOpen} onOpenChange={openSettings} />
              {ttsSupported && (
                <button type="button" onClick={(e) => { toggleVoice(); blurAfterMouse(e); }}
                  title={settings.voiceover ? 'Turn voiceover off' : 'Turn voiceover on'}
                  aria-label={settings.voiceover ? 'Turn voiceover off' : 'Turn voiceover on'}
                  aria-pressed={settings.voiceover}
                  className={`${readerIconBtn} ${settings.voiceover ? iconActive : iconIdle}`}>
                  {settings.voiceover ? <Volume2 className="w-[18px] h-[18px]" /> : <VolumeX className="w-[18px] h-[18px]" />}
                </button>
              )}
              <ChapterDrawer
                documentId={docId}
                documentTitle={doc.title}
                position={wordIndex}
                totalWords={totalWords}
                wpm={settings.wpm}
                prefix={prefix}
                onSeek={seekToWord}
                open={drawerOpen}
                onOpenChange={setDrawerOpen}
              />
              <button type="button" onClick={(e) => { setLyricsOpen(o => !o); blurAfterMouse(e); }}
                title={lyricsOpen ? 'Back to word view (T)' : 'Full text (T)'}
                aria-label={lyricsOpen ? 'Back to word view' : 'Show full text'}
                aria-pressed={lyricsOpen}
                className={`${readerIconBtn} ${lyricsOpen ? iconActive : iconIdle}`}>
                <AlignLeft className="w-[18px] h-[18px]" />
              </button>
            </div>

            <DropdownMenu open={moreOpen} onOpenChange={setMoreOpen}>
              <DropdownMenuTrigger asChild>
                <button type="button" title="More" aria-label="More options"
                  className={`${readerIconBtn} ${moreOpen ? iconActive : iconIdle}`}>
                  <MoreHorizontal className="w-[18px] h-[18px]" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                side="top" align="end" sideOffset={12}
                onCloseAutoFocus={(e) => e.preventDefault()}
                className="z-[75] min-w-[230px] rounded-xl border-hairline-2 p-1.5 text-text-1"
                style={{ background: 'hsl(var(--surface))', boxShadow: 'var(--shadow-soft)' }}>
                {isSmall && (
                  <>
                    <MenuItem icon={<SlidersHorizontal />} onSelect={() => openSettings(true)}>Reading preferences</MenuItem>
                    {ttsSupported && (
                      <MenuItem icon={settings.voiceover ? <Volume2 /> : <VolumeX />} onSelect={toggleVoice}>
                        Voiceover {settings.voiceover ? 'on' : 'off'}
                      </MenuItem>
                    )}
                    <MenuItem icon={<ListOrdered />} onSelect={() => setDrawerOpen(true)}>
                      Chapters{currentChapter ? ` · Ch ${chapterLabel(currentChapter)}` : ''}
                    </MenuItem>
                    <MenuItem icon={<AlignLeft />} onSelect={() => setLyricsOpen(o => !o)}>
                      {lyricsOpen ? 'Back to word view' : 'Full text'}
                    </MenuItem>
                    <DropdownMenuSeparator className="bg-foreground/[0.08]" />
                  </>
                )}
                {currentChapter && (
                  <>
                    <MenuItem icon={<Repeat />} onSelect={restartChapter}>Restart chapter</MenuItem>
                    <MenuItem icon={<SkipForward />} onSelect={skipChapter}>Skip chapter</MenuItem>
                    <DropdownMenuSeparator className="bg-foreground/[0.08]" />
                  </>
                )}
                <MenuItem icon={<ChevronsLeft />} onSelect={() => jumpSentence(-1)} disabled={isEmpty}>Previous sentence</MenuItem>
                <MenuItem icon={<ChevronsRight />} onSelect={() => jumpSentence(1)} disabled={isEmpty || atEnd}>Next sentence</MenuItem>
                <MenuItem icon={<Focus />} onSelect={() => setFocusMode(f => !f)}>
                  Focus mode {focusMode ? 'on' : 'off'}
                </MenuItem>
                <MenuItem icon={<Undo2 />} onSelect={() => { playerRef.current.pause(); playerRef.current.seek(0); setHasStarted(false); }} disabled={isEmpty || player.index === 0}>
                  Start from the beginning
                </MenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </div>

      {/* Full-text view */}
      {lyricsOpen && !isEmpty && (
        <LyricsView
          tokens={tokens}
          currentIndex={player.index}
          chapters={sortedChapters}
          chunkSize={chunkSize}
          currentChapter={currentChapter}
          onSeekChunk={seekChunk}
          onClose={() => setLyricsOpen(false)}
        />
      )}

      {/* End of document: its own scrollable layer, outside the gesture surface */}
      {atEnd && !bookDone && (
        <div role="dialog" aria-modal="true" aria-label="Session complete"
          className="fixed inset-0 z-[60] overflow-y-auto overscroll-contain bg-background/95 backdrop-blur-xl animate-fade-in safe-top safe-bottom safe-x">
          <div className="min-h-full flex items-center justify-center px-4 py-12">
            <SessionEndCard
              documentId={docId}
              text={doc.text}
              cachedSummary={aiCache.summary}
              cachedQuiz={aiCache.quiz}
              cacheReady={aiCacheReady}
              onSummary={onSummary}
              onQuiz={onQuiz}
              onRestart={() => { playerRef.current.seek(0); setHasStarted(false); }}
              onExit={() => navigate('/library')}
            />
          </div>
        </div>
      )}

      {/* Chapter complete interstitial */}
      {chapterDone && (
        <ChapterCompleteScreen
          chapter={chapterDone.chapter}
          wordsRead={chapterDone.wordsRead}
          secondsTaken={chapterDone.secondsTaken}
          hasNext={!!nextQueuedChapter(sortedChapters, chapterDone.chapter.id)}
          onNext={() => {
            const next = nextQueuedChapter(sortedChapters, chapterDone.chapter.id);
            setChapterDone(null);
            if (next) {
              const here = chapterAt(sortedChapters, wordIndex);
              if (here?.id !== next.id) seekToChapterStart(next);
              unlockAmbientAudio();
              playerRef.current.play();
            } else {
              setBookDone(true);
            }
          }}
          onBreak={() => setChapterDone(null)}
        />
      )}

      {/* Book complete celebration */}
      {bookDone && (
        <BookCompleteScreen
          title={doc.title}
          author={doc.author}
          totalWords={totalWords}
          sessionSeconds={Math.round(sessionRef.current.totalMs / 1000)}
          sessionWords={sessionRef.current.totalWords}
          onClose={() => { setBookDone(false); navigate('/library'); }}
          onRecap={() => setBookDone(false)}
        />
      )}
    </div>
  );
}

function MenuItem({ icon, children, onSelect, disabled }: {
  icon: React.ReactElement<{ className?: string }>;
  children: React.ReactNode;
  onSelect: () => void;
  disabled?: boolean;
}) {
  return (
    <DropdownMenuItem
      onSelect={onSelect}
      disabled={disabled}
      className="gap-3 px-3 py-2.5 rounded-lg text-[14px] text-text-2 cursor-pointer focus:bg-foreground/[0.06] focus:text-text-1 [&_svg]:w-4 [&_svg]:h-4 [&_svg]:shrink-0">
      {icon}
      <span className="truncate">{children}</span>
    </DropdownMenuItem>
  );
}
