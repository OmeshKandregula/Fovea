// Body-doubling rooms: live presence-based focus sessions via Firebase Realtime Database.
// Each member broadcasts: name, reading status, doc_id, doc_title, progress.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/hooks/use-auth';
import { useStore } from '@/lib/store';
import { useRoomChannel, type RoomMember } from '@/hooks/use-room-channel';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Cover } from '@/components/Cover';
import { Users, Copy, LogOut, Plus, ArrowRight, Sparkles, BookOpen, BarChart2 } from 'lucide-react';
import { toast } from 'sonner';

const randomCode = () =>
  Math.random().toString(36).slice(2, 6).toUpperCase() +
  Math.random().toString(36).slice(2, 4).toUpperCase();

export default function Rooms() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const room = params.get('r')?.toUpperCase() ?? '';
  const [joinCode, setJoinCode] = useState('');
  const navigate = useNavigate();
  const documents = useStore(s => s.documents);

  const create = () => setParams({ r: randomCode() });
  const join = () => { if (joinCode.trim()) setParams({ r: joinCode.trim().toUpperCase() }); };

  if (!user) return null;

  return (
    <div className="max-w-[1240px] mx-auto px-5 sm:px-8 lg:px-14 pt-8 md:pt-14 pb-28 md:pb-16">
      <div className="mb-12 animate-fade-up">
        <div className="eyebrow mb-3.5">Body-doubling</div>
        <h1 className="font-display text-4xl md:text-[54px] leading-[1.0] font-normal m-0" style={{ letterSpacing: '-0.025em' }}>
          Read <em className="italic font-medium">together</em>, alone.
        </h1>
        <p className="text-text-2 text-[15px] mt-3.5 max-w-[560px] leading-[1.5]">
          Share a room with a friend. Knowing someone else is on the page is sometimes all it takes to start.
        </p>
      </div>

      {!room ? (
        <Lobby joinCode={joinCode} setJoinCode={setJoinCode} onCreate={create} onJoin={join} />
      ) : (
        <RoomView
          code={room}
          userId={user.id}
          userName={user.email?.split('@')[0] ?? 'Reader'}
          documents={documents}
          onLeave={() => setParams({})}
          onPickDoc={(id, title) => navigate(`/read/${id}?room=${room}`)}
        />
      )}
    </div>
  );
}

// ── Lobby ──────────────────────────────────────────────────────────────────────
function Lobby({ joinCode, setJoinCode, onCreate, onJoin }: {
  joinCode: string; setJoinCode: (v: string) => void;
  onCreate: () => void; onJoin: () => void;
}) {
  return (
    <div className="grid md:grid-cols-[1.1fr_1fr] gap-5">
      <button type="button"
        onClick={onCreate}
        className="group relative text-left cursor-pointer rounded-2xl border border-hairline overflow-hidden p-6 sm:p-10 flex flex-col justify-between gap-6 min-h-[240px] sm:min-h-[280px] transition-all hover:-translate-y-0.5 outline-none focus-visible:ring-1 focus-visible:ring-accent/50"
        style={{ background: 'linear-gradient(135deg, hsl(var(--accent) / 0.05), transparent 60%), hsl(var(--surface))', boxShadow: 'var(--shadow-soft)' }}>
        <div aria-hidden className="absolute -top-24 -right-24 w-[360px] h-[360px] rounded-full pointer-events-none opacity-60 group-hover:opacity-100 transition-opacity"
          style={{ background: 'radial-gradient(circle, hsl(var(--accent) / 0.18), transparent 60%)' }} />
        <div className="relative">
          <div className="font-mono text-[11px] tracking-[0.3em] text-accent uppercase flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5" /> Start a session
          </div>
          <h2 className="font-display text-3xl md:text-[36px] font-medium m-0 mt-3" style={{ letterSpacing: '-0.02em', lineHeight: 1.05 }}>
            Open a new room
          </h2>
          <p className="text-text-2 text-[14px] mt-3 max-w-[380px] leading-[1.5]">
            We'll generate a private code you can share. Read the same book or each do your own thing.
          </p>
        </div>
        <div className="relative inline-flex items-center gap-2.5 self-start px-6 py-3 rounded-full text-sm font-medium transition-transform group-hover:scale-[1.03]"
          style={{ background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>
          <Plus className="w-3.5 h-3.5" /> Create room
        </div>
      </button>

      <div className="rounded-2xl border border-hairline bg-surface/60 p-6 sm:p-10 flex flex-col justify-between gap-6 min-h-[240px] sm:min-h-[280px]">
        <div>
          <div className="eyebrow flex items-center gap-2"><Users className="w-3.5 h-3.5" /> Have a code?</div>
          <h2 className="font-display text-2xl md:text-[28px] font-medium m-0 mt-3 italic" style={{ letterSpacing: '-0.01em' }}>
            Join a friend
          </h2>
          <p className="text-text-2 text-[14px] mt-3 leading-[1.5]">Paste the 6-character code they sent you.</p>
        </div>
        <div className="flex items-center gap-2 mt-6 px-3 py-1.5 rounded-full bg-background border border-hairline">
          <Input
            placeholder="AB12CD"
            value={joinCode}
            onChange={e => setJoinCode(e.target.value.toUpperCase())}
            onKeyDown={e => e.key === 'Enter' && onJoin()}
            maxLength={8}
            className="border-0 bg-transparent focus-visible:ring-0 font-mono tracking-[0.25em] text-text-1 placeholder:text-text-3 uppercase"
          />
          <Button onClick={onJoin} disabled={!joinCode.trim()} className="rounded-full"
            style={{ background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>
            Join <ArrowRight className="w-3.5 h-3.5 ml-1" />
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── RoomView ───────────────────────────────────────────────────────────────────
function RoomView({ code, userId, userName, documents, onLeave, onPickDoc }: {
  code: string; userId: string; userName: string;
  documents: any[]; onLeave: () => void;
  onPickDoc: (id: string, title: string) => void;
}) {
  const prevReadingRef = useRef<Record<string, boolean>>({});

  const { members, trackUpdate } = useRoomChannel(code, userId, userName, {
    onJoin: (m) => {
      toast(`👋 ${m.name} joined the room`, { duration: 3000 });
    },
    onLeave: (m) => {
      toast(`${m.name} left`, { duration: 2000 });
    },
  });

  // Notify when a partner starts or pauses reading
  useEffect(() => {
    members.forEach(m => {
      if (m.user_id === userId) return;
      const was = prevReadingRef.current[m.user_id];
      if (was === false && m.reading) {
        toast(`📖 ${m.name} started reading${m.doc_title ? ` · ${m.doc_title}` : ''}`, { duration: 3000 });
      } else if (was === true && !m.reading) {
        toast(`⏸ ${m.name} paused`, { duration: 2000 });
      }
      prevReadingRef.current[m.user_id] = m.reading;
    });
  }, [members, userId]);

  const me = members.find(m => m.user_id === userId);
  const others = members.filter(m => m.user_id !== userId);
  const iAmReading = !!me?.reading;
  const readingCount = members.filter(m => m.reading).length;

  // Books that partners are reading (for "read together" suggestions)
  const partnerBooks = useMemo(() => {
    const seen = new Set<string>();
    return others
      .filter(m => m.doc_id && !seen.has(m.doc_id) && seen.add(m.doc_id))
      .map(m => ({ doc_id: m.doc_id!, doc_title: m.doc_title ?? 'Untitled', reader: m.name }));
  }, [others]);

  const setReading = (reading: boolean) => trackUpdate({ reading });

  const pickDoc = (id: string, title: string) => {
    trackUpdate({ reading: true, doc_id: id, doc_title: title });
    onPickDoc(id, title);
  };

  const copyLink = () => {
    navigator.clipboard?.writeText(`${location.origin}/rooms?r=${code}`);
    toast.success('Room link copied');
  };
  const copyCode = () => {
    navigator.clipboard?.writeText(code);
    toast.success('Code copied');
  };

  return (
    <div className="space-y-10 animate-fade-up">
      {/* ── Room hero ── */}
      <section className="relative rounded-2xl border border-hairline overflow-hidden p-6 sm:p-10"
        style={{ background: 'linear-gradient(135deg, hsl(var(--accent) / 0.04), transparent 60%), hsl(var(--surface))', boxShadow: 'var(--shadow-soft)' }}>
        <div aria-hidden className="absolute -top-32 -right-20 w-[420px] h-[420px] rounded-full pointer-events-none opacity-70"
          style={{ background: 'radial-gradient(circle, hsl(var(--accent) / 0.15), transparent 60%)' }} />

        <div className="relative grid md:grid-cols-[1fr_auto] gap-8 items-end">
          <div>
            <div className="eyebrow !tracking-[0.3em] mb-3">Room code</div>
            <button onClick={copyCode}
              className="font-display text-5xl md:text-[64px] font-medium tracking-[0.18em] tabular-nums text-text-1 hover:text-accent transition-colors"
              title="Click to copy">
              {code}
            </button>
            <div className="text-text-2 text-[14px] mt-3 italic font-display">
              {members.length} reader{members.length === 1 ? '' : 's'} here
              {readingCount > 0 && <> · <span className="text-accent">{readingCount} reading right now</span></>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 relative">
            <Button variant="outline" onClick={copyLink} className="rounded-full border-hairline">
              <Copy className="w-3.5 h-3.5 mr-1.5" /> Copy invite
            </Button>
            <Button variant="ghost" onClick={onLeave} className="rounded-full text-text-2 hover:text-text-1">
              <LogOut className="w-3.5 h-3.5 mr-1.5" /> Leave
            </Button>
          </div>
        </div>

        {/* Member roster */}
        <div className="relative mt-8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
          {members.map(m => {
            const isYou = m.user_id === userId;
            const docObj = m.doc_id ? documents.find(d => d.id === m.doc_id) : null;
            return (
              <div key={m.user_id}
                className="px-3 py-3 rounded-xl border flex flex-col gap-2 transition-all"
                style={{
                  borderColor: m.reading ? 'hsl(var(--accent) / 0.35)' : 'hsl(var(--foreground) / 0.06)',
                  background: m.reading ? 'hsl(var(--accent) / 0.04)' : 'hsl(var(--background) / 0.4)',
                }}>
                {/* Name row */}
                <div className="flex items-center gap-2.5">
                  <div className="relative shrink-0">
                    <div className="w-2 h-2 rounded-full"
                      style={{ background: m.reading ? 'hsl(var(--accent))' : 'hsl(var(--text-3))' }} />
                    {m.reading && (
                      <div className="absolute inset-0 w-2 h-2 rounded-full animate-ping"
                        style={{ background: 'hsl(var(--accent))' }} />
                    )}
                  </div>
                  <div className="text-sm text-text-1 truncate">
                    {m.name}{isYou && <span className="text-text-3 text-[11px]"> · you</span>}
                  </div>
                </div>

                {/* Book + progress */}
                {m.doc_title && (
                  <div className="flex items-center gap-2 pl-4">
                    {docObj && (
                      <div className="shrink-0 rounded overflow-hidden opacity-80">
                        <Cover data={docObj} w={24} h={36} />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-[11px] text-text-2 truncate leading-tight">{m.doc_title}</div>
                      {m.progress != null && (
                        <div className="mt-1 h-0.5 w-full rounded-full bg-foreground/[0.08]">
                          <div className="h-full rounded-full transition-[width] duration-1000"
                            style={{ width: `${Math.round(m.progress * 100)}%`, background: 'hsl(var(--accent))' }} />
                        </div>
                      )}
                      {m.progress != null && (
                        <div className="font-mono text-[9px] text-text-3 mt-0.5">{Math.round(m.progress * 100)}%</div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Status toggle */}
        <div className="relative mt-6 flex gap-2">
          <button
            onClick={() => setReading(!iAmReading)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-medium transition-all"
            style={{
              background: iAmReading ? 'hsl(var(--accent))' : 'hsl(var(--text-1))',
              color: 'hsl(var(--background))',
            }}>
            <BookOpen className="w-3.5 h-3.5" />
            {iAmReading ? 'Reading · tap to pause' : 'Mark as reading'}
          </button>
        </div>
      </section>

      {/* ── Read together suggestion ── */}
      {partnerBooks.length > 0 && (
        <section>
          <div className="eyebrow mb-4 flex items-center gap-2">
            <BarChart2 className="w-3.5 h-3.5 text-accent" /> Reading together
          </div>
          <div className="flex flex-col gap-2">
            {partnerBooks.map(pb => {
              const docObj = documents.find(d => d.id === pb.doc_id);
              if (!docObj) return null;
              return (
                <button key={pb.doc_id}
                  onClick={() => pickDoc(pb.doc_id, pb.doc_title)}
                  className="flex items-center gap-4 p-4 rounded-xl border border-hairline hover:border-accent/40 transition-all text-left group"
                  style={{ background: 'hsl(var(--surface) / 0.6)' }}>
                  <Cover data={docObj} w={40} h={60} />
                  <div className="flex-1 min-w-0">
                    <div className="text-[11px] font-mono text-accent uppercase tracking-wider mb-1">
                      {pb.reader} is reading this
                    </div>
                    <div className="font-display text-base font-medium text-text-1 truncate">{pb.doc_title}</div>
                    {docObj.author && <div className="text-[12px] text-text-3 italic">{docObj.author}</div>}
                  </div>
                  <div className="shrink-0 text-[12px] font-mono text-accent opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1">
                    Read together <ArrowRight className="w-3 h-3" />
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* ── Pick something ── */}
      <section>
        <div className="flex justify-between items-end mb-6">
          <div>
            <div className="eyebrow mb-2">From your shelf</div>
            <h3 className="font-display text-2xl m-0 italic font-normal" style={{ letterSpacing: '-0.01em' }}>
              {partnerBooks.length > 0 ? 'Or pick something different' : 'Pick something to read'}
            </h3>
          </div>
        </div>

        {documents.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-hairline-2 bg-surface/50 p-12 text-center">
            <p className="text-text-2 mb-4">Your shelf is empty. Add something to your library first.</p>
          </div>
        ) : (
          <div className="flex gap-6 overflow-x-auto pb-2 mask-fade-r">
            {documents.slice(0, 12).map(d => (
              <button key={d.id}
                onClick={() => pickDoc(d.id, d.title)}
                className="group flex flex-col items-start gap-2.5 shrink-0 cursor-pointer text-left">
                <div className="transition-transform group-hover:-translate-y-1.5 relative">
                  <Cover data={d} w={140} h={210} />
                  {/* Highlight if partner reading same book */}
                  {partnerBooks.some(pb => pb.doc_id === d.id) && (
                    <div className="absolute inset-0 rounded-lg ring-2 ring-accent/60 ring-offset-1"
                      style={{ boxShadow: '0 0 16px hsl(var(--accent) / 0.4)' }} />
                  )}
                </div>
                <div className="max-w-[140px]">
                  <div className="font-display text-xs text-text-1 font-medium leading-tight line-clamp-2">{d.title}</div>
                  {d.author && <div className="font-display text-[11px] text-text-3 italic">{d.author}</div>}
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
