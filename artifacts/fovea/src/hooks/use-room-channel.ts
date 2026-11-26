// Presence for body-doubling rooms, using Firebase Realtime Database.
// Each member writes rooms/{code}/members/{uid}; onDisconnect removes the entry
// when the tab closes or the connection drops.
import { useCallback, useEffect, useRef, useState } from "react";
import { onDisconnect, onValue, ref, remove, set, update, type DatabaseReference } from "firebase/database";
import { rtdb } from "@/lib/firebase";

export type RoomMember = {
  user_id: string;
  name: string;
  reading: boolean;
  joined_at: number;
  doc_id?: string;
  doc_title?: string;
  progress?: number;
};

// Realtime Database rejects undefined values.
function clean<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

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
  const meRef = useRef<DatabaseReference | null>(null);
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  useEffect(() => {
    if (!code || !userId) return;
    const safeCode = code.replace(/[^A-Z0-9]/gi, "").slice(0, 12);
    if (!safeCode) return;

    const membersRef = ref(rtdb, `rooms/${safeCode}/members`);
    const me = ref(rtdb, `rooms/${safeCode}/members/${userId}`);
    meRef.current = me;

    const presence: RoomMember = { user_id: userId, name: userName, reading: false, joined_at: Date.now() };
    onDisconnect(me).remove().catch(() => {});
    set(me, clean(presence)).catch((e) => console.warn("[room] join failed", e));

    let previous: Map<string, RoomMember> | null = null;
    const unsubscribe = onValue(membersRef, (snap) => {
      const value = (snap.val() ?? {}) as Record<string, RoomMember>;
      const current = new Map(Object.entries(value));
      setMembers([...current.values()].sort((a, b) => a.joined_at - b.joined_at));
      if (previous) {
        current.forEach((m, uid) => {
          if (uid !== userId && !previous!.has(uid)) callbacksRef.current?.onJoin?.(m);
        });
        previous.forEach((m, uid) => {
          if (uid !== userId && !current.has(uid)) callbacksRef.current?.onLeave?.(m);
        });
      }
      previous = current;
    });

    return () => {
      unsubscribe();
      meRef.current = null;
      onDisconnect(me).cancel().catch(() => {});
      remove(me).catch(() => {});
    };
  }, [code, userId, userName]);

  const trackUpdate = useCallback(
    async (patch: Partial<Omit<RoomMember, "user_id" | "name" | "joined_at">>) => {
      if (meRef.current) await update(meRef.current, clean(patch)).catch(() => {});
    },
    [],
  );

  return { members, trackUpdate };
}
