// Body-doubling rooms: live presence-based focus sessions via Supabase Realtime.
// No DB tables needed — just a presence channel per room code.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { useStore } from '@/lib/store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Cover } from '@/components/Cover';
import { Users, Copy, Play, Pause, LogOut, Plus, ArrowRight, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import type { RealtimeChannel } from '@supabase/supabase-js';

type Member = {
  user_id: string;
  name: string;
  reading: boolean;
  joined_at: number;
};

const randomCode = () =>
  Math.random().toString(36).slice(2, 6).toUpperCase() + Math.random().toString(36).slice(2, 4).toUpperCase();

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
    <div className="max-w-[1240px] mx-auto px-6 md:px-14 pt-10 md:pt-14 pb-24">
      {/* Header */}
      <div className="mb-12 animate-fade-up">
        <div className="eyebrow mb-3.5">Body-doubling</div>
        <h1 className="font-display text-4xl md:text-[54px] leading-[1.0] font-normal m-0" style={{ letterSpacing: '-0.025em' }}>
          Read <em className="italic font-medium">together</em>, alone.
        </h1>
        <p className="text-text-2 text-[15px] mt-3.5 max-w-[560px] leading-[1.5]">
          Share a room with a friend. Knowing someone else is on the page is sometimes all it takes to start.
        </p>
      </div>

      {!room ? <Lobby joinCode={joinCode} setJoinCode={setJoinCode} onCreate={create} onJoin={join} /> : (
        <RoomView
          code={room}
          userId={user.id}
          userName={user.email?.split('@')[0] ?? 'Reader'}
          documents={documents}
          onLeave={() => setParams({})}
          onPickDoc={(id) => navigate(`/read/${id}?room=${room}`)}
        />
      )}
    </div>
  );
}

function Lobby({ joinCode, setJoinCode, onCreate, onJoin }: {
  joinCode: string; setJoinCode: (v: string) => void; onCreate: () => void; onJoin: () => void;
}) {
  return (
    <div className="grid md:grid-cols-[1.1fr_1fr] gap-5">
      {/* Create — feature card */}
      <div
        onClick={onCreate}
        className="group relative cursor-pointer rounded-2xl border border-hairline overflow-hidden p-10 flex flex-col justify-between min-h-[280px] transition-all hover:-translate-y-0.5"
        style={{
          background: 'linear-gradient(135deg, hsl(var(--accent) / 0.05), transparent 60%), hsl(var(--surface))',
          boxShadow: 'var(--shadow-soft)',
        }}>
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
            We'll generate a private code you can share. Up to a small group of focused readers.
          </p>
        </div>
        <div className="relative inline-flex items-center gap-2.5 self-start px-6 py-3 rounded-full text-sm font-medium transition-transform group-hover:scale-[1.03]"
          style={{ background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>
          <Plus className="w-3.5 h-3.5" />
          Create room
        </div>
      </div>

      {/* Join — quieter card */}
      <div className="rounded-2xl border border-hairline bg-surface/60 p-10 flex flex-col justify-between min-h-[280px]">
        <div>
          <div className="eyebrow flex items-center gap-2"><Users className="w-3.5 h-3.5" /> Have a code?</div>
          <h2 className="font-display text-2xl md:text-[28px] font-medium m-0 mt-3 italic" style={{ letterSpacing: '-0.01em' }}>
            Join a friend
          </h2>
          <p className="text-text-2 text-[14px] mt-3 leading-[1.5]">
            Paste the 6-character code they sent you.
          </p>
        </div>
        <div className="flex items-center gap-2 mt-6 px-3 py-1.5 rounded-full bg-background border border-hairline">
          <Input
            placeholder="AB12CD"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            onKeyDown={(e) => e.key === 'Enter' && onJoin()}
            maxLength={8}
            className="border-0 bg-transparent focus-visible:ring-0 font-mono tracking-[0.25em] text-text-1 placeholder:text-text-3 uppercase"
          />
          <Button onClick={onJoin} disabled={!joinCode.trim()}
            className="rounded-full"
            style={{ background: 'hsl(var(--text-1))', color: 'hsl(var(--background))' }}>
            Join <ArrowRight className="w-3.5 h-3.5 ml-1" />
          </Button>
        </div>
      </div>
    </div>
  );
}

function RoomView({
  code, userId, userName, documents, onLeave, onPickDoc,
}: {
  code: string; userId: string; userName: string;
  documents: any[]; onLeave: () => void; onPickDoc: (id: string) => void;
}) {
  const [members, setMembers] = useState<Member[]>([]);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const me = useMemo<Member>(() => ({ user_id: userId, name: userName, reading: false, joined_at: Date.now() }), [userId, userName]);

  useEffect(() => {
    const channel = supabase.channel(`room:${code}`, { config: { presence: { key: userId } } });
    channelRef.current = channel;
    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState<Member>();
        const all = Object.values(state).flat() as Member[];
        setMembers(all.sort((a, b) => a.joined_at - b.joined_at));
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') await channel.track(me);
      });
    return () => { channel.unsubscribe(); channelRef.current = null; };
  }, [code, userId, me]);

  const setReading = async (reading: boolean) => {
    if (!channelRef.current) return;
    await channelRef.current.track({ ...me, reading });
  };

  const copyLink = () => {
    const url = `${location.origin}/rooms?r=${code}`;
    navigator.clipboard?.writeText(url);
    toast.success('Room link copied');
  };

  const copyCode = () => {
    navigator.clipboard?.writeText(code);
    toast.success('Code copied');
  };

  const readingCount = members.filter(m => m.reading).length;
  const meMember = members.find(m => m.user_id === userId);
  const iAmReading = !!meMember?.reading;

  return (
    <div className="space-y-10">
      {/* Room hero */}
      <section
        className="relative rounded-2xl border border-hairline overflow-hidden p-10"
        style={{
          background: 'linear-gradient(135deg, hsl(var(--accent) / 0.04), transparent 60%), hsl(var(--surface))',
          boxShadow: 'var(--shadow-soft)',
        }}>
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
              {members.length} reader{members.length === 1 ? '' : 's'} here · <span className="text-accent">{readingCount}</span> reading right now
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
        <div className="relative mt-8 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
          {members.map(m => {
            const isYou = m.user_id === userId;
            return (
              <div key={m.user_id}
                className="px-4 py-3 rounded-xl border flex items-center gap-3 transition-colors"
                style={{
                  borderColor: m.reading ? 'hsl(var(--accent) / 0.35)' : 'hsl(var(--foreground) / 0.06)',
                  background: m.reading ? 'hsl(var(--accent) / 0.04)' : 'hsl(var(--background) / 0.4)',
                }}>
                <div className="relative">
                  <div className="w-2 h-2 rounded-full"
                    style={{ background: m.reading ? 'hsl(var(--accent))' : 'hsl(var(--text-3))' }} />
                  {m.reading && (
                    <div className="absolute inset-0 w-2 h-2 rounded-full animate-ping"
                      style={{ background: 'hsl(var(--accent))' }} />
                  )}
                </div>
                <div className="text-sm text-text-1 truncate">
                  {m.name}{isYou && <span className="text-text-3"> · you</span>}
                </div>
              </div>
            );
          })}
        </div>

        {/* Status toggle */}
        <div className="relative mt-7 flex gap-2">
          <button onClick={() => setReading(true)}
            disabled={iAmReading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-medium transition-all"
            style={{
              background: iAmReading ? 'hsl(var(--accent))' : 'hsl(var(--text-1))',
              color: 'hsl(var(--background))',
              opacity: iAmReading ? 0.85 : 1,
            }}>
            <Play className="w-3 h-3" fill="currentColor" />
            {iAmReading ? 'Reading' : 'Mark reading'}
          </button>
          <button onClick={() => setReading(false)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-hairline text-text-2 hover:text-text-1 text-sm transition-colors">
            <Pause className="w-3 h-3" /> Pause
          </button>
        </div>
      </section>

      {/* Pick something */}
      <section>
        <div className="flex justify-between items-end mb-6">
          <div>
            <div className="eyebrow mb-2">From your shelf</div>
            <h3 className="font-display text-2xl m-0 italic font-normal" style={{ letterSpacing: '-0.01em' }}>
              Pick something to read together
            </h3>
          </div>
        </div>

        {documents.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-hairline-2 bg-surface/50 p-12 text-center">
            <p className="text-text-2 mb-4">Your shelf is empty. Add something to your library to start a shared session.</p>
          </div>
        ) : (
          <div className="flex gap-6 overflow-x-auto pb-2 mask-fade-r">
            {documents.slice(0, 12).map(d => (
              <button key={d.id}
                onClick={() => { setReading(true); onPickDoc(d.id); }}
                className="group flex flex-col items-start gap-2.5 shrink-0 cursor-pointer text-left">
                <div className="transition-transform group-hover:-translate-y-1.5">
                  <Cover data={d} w={140} h={210} />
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
