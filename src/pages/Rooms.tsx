// Body-doubling rooms: live presence-based focus sessions via Supabase Realtime.
// No DB tables needed — just a presence channel per room code.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { useStore } from '@/lib/store';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Users, Copy, Play, Pause, LogOut, Plus } from 'lucide-react';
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
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Body-doubling rooms</h1>
        <p className="text-muted-foreground mt-1">Read alongside others in real time. Sometimes just knowing someone else is reading helps you start.</p>
      </div>

      {!room ? (
        <div className="grid sm:grid-cols-2 gap-4">
          <Card className="p-6 space-y-3">
            <div className="font-semibold flex items-center gap-2"><Plus className="w-4 h-4" /> Start a room</div>
            <p className="text-sm text-muted-foreground">Get a code to share with friends.</p>
            <Button onClick={create}>Create room</Button>
          </Card>
          <Card className="p-6 space-y-3">
            <div className="font-semibold flex items-center gap-2"><Users className="w-4 h-4" /> Join a room</div>
            <Input
              placeholder="Enter code (e.g. AB12CD)"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && join()}
            />
            <Button onClick={join} disabled={!joinCode.trim()}>Join</Button>
          </Card>
        </div>
      ) : (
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

  const readingCount = members.filter(m => m.reading).length;

  return (
    <div className="space-y-5">
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs text-muted-foreground">Room code</div>
            <div className="text-3xl font-bold tracking-widest tabular-nums">{code}</div>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={copyLink}><Copy className="w-4 h-4 mr-1" /> Copy invite</Button>
            <Button variant="ghost" onClick={onLeave}><LogOut className="w-4 h-4 mr-1" /> Leave</Button>
          </div>
        </div>
        <div className="text-sm text-muted-foreground">
          {members.length} reader{members.length === 1 ? '' : 's'} here · {readingCount} reading right now
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
          {members.map(m => (
            <div key={m.user_id} className={`p-3 rounded-lg border flex items-center gap-2 ${m.reading ? 'border-primary/50 bg-primary/5' : 'border-border'}`}>
              <div className={`w-2 h-2 rounded-full ${m.reading ? 'bg-primary animate-pulse' : 'bg-muted-foreground/40'}`} />
              <div className="text-sm truncate">{m.name}{m.user_id === userId && ' (you)'}</div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-6 space-y-3">
        <div className="font-semibold">Pick something to read together</div>
        <p className="text-sm text-muted-foreground">When you start, others see your status flip to "reading". Solidarity in focus.</p>
        {documents.length === 0 ? (
          <p className="text-sm text-muted-foreground">Add something to your library first.</p>
        ) : (
          <div className="grid sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto">
            {documents.slice(0, 20).map(d => (
              <button key={d.id} onClick={() => { setReading(true); onPickDoc(d.id); }}
                className="text-left p-3 rounded-md border border-border hover:border-primary/60 transition-colors">
                <div className="font-medium text-sm line-clamp-1">{d.title}</div>
                <div className="text-xs text-muted-foreground">{d.wordCount.toLocaleString()} words</div>
              </button>
            ))}
          </div>
        )}
        <div className="flex gap-2 pt-1">
          <Button variant="outline" size="sm" onClick={() => setReading(true)}><Play className="w-3 h-3 mr-1" /> Mark reading</Button>
          <Button variant="ghost" size="sm" onClick={() => setReading(false)}><Pause className="w-3 h-3 mr-1" /> Mark paused</Button>
        </div>
      </Card>
    </div>
  );
}
