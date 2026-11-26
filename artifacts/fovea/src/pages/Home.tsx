import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '@/lib/store';
import { useAuth } from '@/hooks/use-auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ArrowRight, Plus, Link as LinkIcon, Loader2, Play, Check } from 'lucide-react';
import { estimateMinutes } from '@/lib/rsvp';
import { extractArticle } from '@/lib/article';
import { importDocument } from '@/lib/import';
import { toast } from 'sonner';
import { Cover } from '@/components/Cover';
import { localDayKey } from '@/lib/dates';
import { currentStreak } from '@/lib/streak';

function FlameIcon({ size = 22 }: { size?: number }) {
  return (
    <span className="inline-grid place-items-center text-fire animate-flicker"
      style={{ width: size, height: size, filter: 'drop-shadow(0 0 8px hsl(var(--fire) / 0.4))' }}>
      <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor">
        <path d="M12 2c.5 4 4 5 4 9.5a4 4 0 0 1-8 .3c0-1.6.6-2.6 1.6-3.4-.2 1.7.9 2.5 1.8 2.5 0-2.6.6-5.7.6-8.9z" />
      </svg>
    </span>
  );
}

function StreakCard({ days }: { days: number }) {
  return (
    <div className="inline-flex items-center gap-3.5 px-5 py-3.5 rounded-2xl border"
      style={{
        background: 'linear-gradient(135deg, hsl(var(--fire) / 0.06), hsl(var(--fire) / 0.02))',
        borderColor: 'hsl(var(--fire) / 0.18)',
      }}>
      <FlameIcon size={26} />
      <div>
        <div className="eyebrow !tracking-[0.2em]">Streak</div>
        <div className="flex items-baseline gap-1.5">
          <span className="font-mono text-2xl font-medium text-text-1">{days}</span>
          <span className="text-[13px] text-text-2">days</span>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div>
      <div className="font-mono text-[10px] tracking-[0.25em] text-text-3 uppercase mb-1.5">{label}</div>
      <div className="flex items-baseline gap-1.5">
        <span className="font-mono text-2xl font-medium text-text-1">{value}</span>
        <span className="text-xs text-text-2">{sub}</span>
      </div>
    </div>
  );
}

function SectionTitle({ small, title, inline }: { small: string; title: string; inline?: boolean }) {
  return (
    <div className={inline ? '' : 'mb-6'}>
      <div className="eyebrow mb-2">{small}</div>
      <h3 className="font-display text-2xl m-0 italic font-normal" style={{ letterSpacing: '-0.01em' }}>{title}</h3>
    </div>
  );
}

export default function Home() {
  const documents = useStore(s => s.documents);
  const sessions = useStore(s => s.sessions);
  const streak = useStore(s => s.streak);
  const wpm = useStore(s => s.settings.wpm);
  const { user } = useAuth();
  const navigate = useNavigate();
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [doneIds, setDoneIds] = useState<Set<string>>(new Set());

  const importUrl = async () => {
    if (!user || !url.trim()) return;
    setBusy(true);
    try {
      toast.info('Fetching article…');
      const art = await extractArticle(url.trim());
      const doc = await importDocument(user.id, {
        title: art.title, author: art.author, text: art.text,
        format: 'article', sourceUrl: art.sourceUrl,
        detect: { kind: 'html', sections: art.sections },
      });
      setUrl('');
      navigate(`/read/${doc.id}`);
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };

  const libraryLoaded = useStore(s => s.libraryLoaded);
  // Most recently touched document that isn't finished yet.
  const resume = [...documents]
    .filter(d => d.position < d.wordCount)
    .sort((a, b) => (b.lastReadAt ?? b.createdAt) - (a.lastReadAt ?? a.createdAt))[0];
  const recent = documents.filter(d => !resume || d.id !== resume.id).slice(0, 8);
  const todayWords = streak.history[localDayKey()] ?? 0;
  const streakDays = currentStreak(streak);
  const avgWpm = sessions.length ? Math.round(sessions.reduce((s, x) => s + x.wpm, 0) / sessions.length) : wpm;

  const now = new Date();
  const dateStr = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  const greeting = now.getHours() < 12 ? 'Good morning' : now.getHours() < 18 ? 'Good afternoon' : 'Good evening';
  const name = user?.name?.split(' ')[0] || user?.email?.split('@')[0] || 'reader';

  const minsLeft = resume ? estimateMinutes(resume.wordCount - resume.position, wpm) : 0;
  const progress = resume ? resume.position / Math.max(1, resume.wordCount) : 0;

  const quests = [
    { id: 'q1', label: `Read for 15 minutes`, done: todayWords >= wpm * 15 },
    { id: 'q2', label: 'Finish a chapter', done: false },
    { id: 'q3', label: `Try ${wpm + 40} WPM`, done: false },
  ];

  return (
    <div className="max-w-[1240px] mx-auto px-5 sm:px-8 lg:px-14 pt-8 md:pt-14 pb-28 md:pb-16">
      {/* top meta */}
      <div className="flex flex-col md:flex-row gap-6 justify-between items-start mb-12 animate-fade-up">
        <div>
          <div className="eyebrow mb-3.5">{dateStr}</div>
          <h1 className="font-display text-4xl md:text-[54px] leading-[1.0] font-normal m-0" style={{ letterSpacing: '-0.025em' }}>
            {greeting}, <em className="italic font-medium">{name}</em>.
          </h1>
          <div className="text-text-2 text-[15px] mt-3.5 max-w-[520px] leading-[1.5]">
            {!libraryLoaded
              ? <>Loading your library…</>
              : resume
                ? <>You're reading <span className="text-text-1">{resume.title}</span>. About {minsLeft} {minsLeft === 1 ? 'minute' : 'minutes'} left at your current pace.</>
                : documents.length
                  ? <>You're all caught up. Pick something new from your shelf.</>
                  : <>Your shelf is empty. Paste an article link below to get started.</>}
          </div>
        </div>
        <StreakCard days={streakDays} />
      </div>

      {/* URL import bar */}
      <div className="flex items-center gap-2 px-4 py-2 rounded-2xl bg-surface border border-hairline mb-8">
        <LinkIcon className="w-4 h-4 text-text-3 ml-1" />
        <Input
          placeholder="Paste any article URL — Substack, Medium, news…"
          value={url}
          onChange={e => setUrl(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && importUrl()}
          disabled={busy}
          className="border-0 bg-transparent focus-visible:ring-0 text-text-1 placeholder:text-text-3"
        />
        <Button onClick={importUrl} disabled={!url.trim() || busy} className="rounded-full bg-text-1 text-background hover:bg-foreground/90"
          style={{ background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Read'}
        </Button>
      </div>

      {/* Continue reading stage */}
      {!libraryLoaded ? (
        <div className="rounded-2xl border border-hairline bg-surface/50 h-[260px] animate-pulse" aria-label="Loading" />
      ) : resume ? (
        <ContinueStage
          doc={resume}
          minsLeft={minsLeft}
          progress={progress}
          wpm={wpm}
          onContinue={() => navigate(`/read/${resume.id}`)}
        />
      ) : (
        <div className="rounded-2xl border border-dashed border-hairline-2 bg-surface/50 p-12 text-center">
          <h2 className="font-display text-2xl mb-2">{documents.length ? 'Start something new' : 'Add your first read'}</h2>
          <p className="text-text-2 mb-6">Paste an article link above, or upload a PDF, EPUB or text file.</p>
          <Link to="/library">
            <Button className="rounded-full" style={{ background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>
              <Plus className="w-4 h-4 mr-1" /> Add content
            </Button>
          </Link>
        </div>
      )}

      {/* Quests */}
      <section className="mt-14">
        <SectionTitle small="Tonight" title="Three small things" />
        <div className="flex gap-3 flex-wrap">
          {quests.map((q, i) => {
            const done = q.done || doneIds.has(q.id);
            return (
              <button key={q.id}
                onClick={() => setDoneIds(s => { const n = new Set(s); n.has(q.id) ? n.delete(q.id) : n.add(q.id); return n; })}
                className="inline-flex items-center gap-3.5 px-5 py-3.5 rounded-full border text-sm transition-all opacity-0 animate-fade-up"
                style={{
                  background: done ? 'hsl(var(--success) / 0.04)' : 'hsl(var(--surface))',
                  borderColor: done ? 'hsl(var(--success) / 0.18)' : 'hsl(var(--foreground) / 0.06)',
                  color: done ? 'hsl(var(--text-2))' : 'hsl(var(--text-1))',
                  animationDelay: `${i * 70}ms`,
                }}>
                <span className="w-[18px] h-[18px] rounded-full grid place-items-center transition-all"
                  style={{
                    border: `1.5px solid ${done ? 'hsl(var(--success))' : 'hsl(var(--text-3))'}`,
                    background: done ? 'hsl(var(--success))' : 'transparent',
                    color: 'hsl(var(--background))',
                  }}>
                  {done && <Check className="w-3 h-3" strokeWidth={2.4} />}
                </span>
                <span style={{ textDecoration: done ? 'line-through' : 'none', textDecorationColor: 'hsl(var(--success) / 0.5)' }}>{q.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Today snapshot — small stats row */}
      <section className="mt-14 grid grid-cols-1 sm:grid-cols-3 gap-0 border-y border-hairline divide-y sm:divide-y-0 sm:divide-x divide-[hsl(var(--foreground)/0.06)]">
        <div className="py-6 sm:py-7 sm:pr-8">
          <div className="eyebrow mb-3">Today</div>
          <div className="font-display text-3xl font-normal" style={{ letterSpacing: '-0.02em' }}>{todayWords.toLocaleString()}</div>
          <div className="text-xs text-text-2 italic font-display mt-1">words read</div>
        </div>
        <div className="py-6 sm:py-7 sm:px-8">
          <div className="eyebrow mb-3">Average</div>
          <div className="font-display text-3xl font-normal" style={{ letterSpacing: '-0.02em' }}>{avgWpm}</div>
          <div className="text-xs text-text-2 italic font-display mt-1">words per minute</div>
        </div>
        <div className="py-6 sm:py-7 sm:pl-8">
          <div className="eyebrow mb-3">Library</div>
          <div className="font-display text-3xl font-normal" style={{ letterSpacing: '-0.02em' }}>{documents.length}</div>
          <div className="text-xs text-text-2 italic font-display mt-1">items on your shelf</div>
        </div>
      </section>

      {/* Recent shelf */}
      {recent.length > 0 && (
        <section className="mt-16">
          <div className="flex justify-between items-end mb-6">
            <SectionTitle small="From your shelf" title="Pick up something else" inline />
            <Link to="/library" className="inline-flex items-center gap-2 text-text-2 hover:text-text-1 text-[13px] transition-colors">
              Open library <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="flex gap-6 overflow-x-auto pb-2 mask-fade-r">
            {recent.map(d => <HoverCover key={d.id} doc={d} onClick={() => navigate(`/read/${d.id}`)} />)}
          </div>
        </section>
      )}
    </div>
  );
}

function ContinueStage({ doc, minsLeft, progress, wpm, onContinue }: any) {
  const [hover, setHover] = useState(false);
  return (
    <div
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      onClick={onContinue}
      role="button" tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter') onContinue(); }}
      className="relative cursor-pointer grid grid-cols-1 sm:grid-cols-[auto_1fr] gap-6 sm:gap-10 p-6 sm:p-8 lg:p-10 rounded-2xl border border-hairline overflow-hidden"
      style={{
        background: 'linear-gradient(135deg, hsl(var(--accent) / 0.04), transparent 60%), hsl(var(--surface))',
        transform: hover ? 'translateY(-2px)' : 'translateY(0)',
        boxShadow: hover
          ? '0 30px 80px -30px rgba(0,0,0,.7), 0 0 60px -20px hsl(var(--accent) / 0.18)'
          : 'var(--shadow-soft)',
        transition: 'transform .3s var(--ease), box-shadow .3s var(--ease)',
      }}>
      <div aria-hidden className="absolute -top-24 -right-24 w-[400px] h-[400px] rounded-full pointer-events-none transition-opacity"
        style={{ background: 'radial-gradient(circle, hsl(var(--accent) / 0.18), transparent 60%)', opacity: hover ? 1 : 0.5 }} />
      <div className="relative">
        <div style={{ transform: hover ? 'rotate(-1.5deg) translateY(-4px)' : 'none', transition: 'transform .35s var(--ease)' }}>
          <Cover data={doc} w={160} h={240} lift={hover} />
        </div>
      </div>

      <div className="flex flex-col justify-between sm:min-h-[240px] relative gap-7 min-w-0">
        <div>
          <div className="font-mono text-[11px] tracking-[0.3em] text-accent uppercase">Continue Reading</div>
          <h2 className="font-display text-3xl md:text-[42px] font-medium m-0 mt-3" style={{ letterSpacing: '-0.02em', lineHeight: 1.05 }}>
            {doc.title}
          </h2>
          {doc.author && <div className="text-[15px] text-text-2 italic font-display mt-1">by {doc.author}</div>}

          <div className="mt-6 flex flex-wrap gap-x-8 gap-y-4">
            <Stat label="Words" value={doc.position.toLocaleString()} sub={`of ${doc.wordCount.toLocaleString()}`} />
            <Stat label="Pace" value={String(wpm)} sub="WPM" />
            <Stat label="Left" value={String(minsLeft)} sub="min" />
          </div>
        </div>

        <div>
          <div className="h-[3px] bg-foreground/[0.05] rounded mb-4 overflow-hidden">
            <div className="h-full" style={{
              width: `${progress * 100}%`,
              background: 'linear-gradient(90deg, transparent, hsl(var(--accent)))',
              boxShadow: '0 0 12px hsl(var(--accent) / 0.18)',
            }} />
          </div>
          <div className="flex justify-between items-center">
            <div className="eyebrow !tracking-[0.2em]">{Math.round(progress * 100)}% complete</div>
            <button onClick={(e) => { e.stopPropagation(); onContinue(); }}
              className="inline-flex items-center gap-2.5 px-6 py-3 rounded-full border-0 cursor-pointer text-sm font-medium transition-transform hover:scale-[1.03]"
              style={{ background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>
              <Play className="w-3 h-3" fill="currentColor" />
              Resume
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function HoverCover({ doc, onClick }: any) {
  const [hov, setHov] = useState(false);
  return (
    <div className="flex flex-col items-start gap-2.5">
      <div onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
        onClick={onClick}
        role="button" tabIndex={0} aria-label={`Open ${doc.title}`}
        onKeyDown={(e) => { if (e.key === 'Enter') onClick(); }}
        className="cursor-pointer"
        style={{ transform: hov ? 'translateY(-6px)' : 'translateY(0)', transition: 'transform .3s var(--ease)' }}>
        <Cover data={doc} w={140} h={210} lift={hov} />
      </div>
      <div className="max-w-[140px]">
        <div className="font-display text-xs text-text-1 font-medium leading-tight">{doc.title}</div>
        {doc.author && <div className="font-display text-[11px] text-text-3 italic">{doc.author}</div>}
      </div>
    </div>
  );
}
