// Shared Supabase Realtime presence hook for body-doubling rooms.
// Handles deduplication (same user reconnecting creates two entries),
// stable joined_at, and merged state updates without recreating channels.
import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { RealtimeChannel } from '@supabase/supabase-js';

export type RoomMember = {
  user_id: string;
  name: string;
  reading: boolean;
  joined_at: number;
  doc_id?: string;
  doc_title?: string;
  progress?: number; // 0-1 fraction through document
};

export function useRoomChannel(
  code: string | null,
  userId: string,
  userName: string,
  callbacks?: {
    onJoin?: (member: RoomMember) => void;
    onLeave?: (member: RoomMember) => void;
  },
) {
  const [members, setMembers] = useState<RoomMember[]>([]);
  const channelRef = useRef<RealtimeChannel | null>(null);
  // Accumulate our own tracked state so each update is a full replacement
  const presenceRef = useRef<RoomMember>({
    user_id: userId,
    name: userName,
    reading: false,
    joined_at: 0,
  });
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  useEffect(() => {
    if (!code || !userId) return;
    presenceRef.current = { user_id: userId, name: userName, reading: false, joined_at: 0 };

    const channel = supabase.channel(`room:${code}`, {
      config: { presence: { key: userId } },
    });
    channelRef.current = channel;

    const dedup = (): RoomMember[] => {
      const state = channel.presenceState<RoomMember>();
      // presenceState returns { [key]: RoomMember[] } — take the most recent per user_id
      const byUser = new Map<string, RoomMember>();
      (Object.values(state) as RoomMember[][]).flat().forEach(m => {
        const cur = byUser.get(m.user_id);
        if (!cur || m.joined_at > cur.joined_at) byUser.set(m.user_id, m);
      });
      return [...byUser.values()].sort((a, b) => a.joined_at - b.joined_at);
    };

    channel
      .on('presence', { event: 'sync' }, () => setMembers(dedup()))
      .on('presence', { event: 'join' }, ({ newPresences }) => {
        setMembers(dedup());
        (newPresences as unknown as RoomMember[]).forEach(m => {
          if (m.user_id !== userId) callbacksRef.current?.onJoin?.(m);
        });
      })
      .on('presence', { event: 'leave' }, ({ leftPresences }) => {
        setMembers(dedup());
        (leftPresences as unknown as RoomMember[]).forEach(m => {
          if (m.user_id !== userId) callbacksRef.current?.onLeave?.(m);
        });
      })
      .subscribe(async status => {
        if (status === 'SUBSCRIBED') {
          presenceRef.current.joined_at = Date.now();
          await channel.track(presenceRef.current);
        }
      });

    return () => {
      channel.unsubscribe();
      channelRef.current = null;
    };
  }, [code, userId, userName]);

  const trackUpdate = useCallback(async (patch: Partial<Omit<RoomMember, 'user_id' | 'name' | 'joined_at'>>) => {
    presenceRef.current = { ...presenceRef.current, ...patch };
    await channelRef.current?.track(presenceRef.current);
  }, []);

  return { members, trackUpdate };
}
