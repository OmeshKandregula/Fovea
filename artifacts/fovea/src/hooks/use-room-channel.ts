// WebSocket-based presence hook for body-doubling rooms.
import { useCallback, useEffect, useRef, useState } from "react";
import { API_ORIGIN } from "@/lib/api";

export type RoomMember = {
  user_id: string;
  name: string;
  reading: boolean;
  joined_at: number;
  doc_id?: string;
  doc_title?: string;
  progress?: number;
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
  const wsRef = useRef<WebSocket | null>(null);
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
    presenceRef.current = {
      user_id: userId,
      name: userName,
      reading: false,
      joined_at: Date.now(),
    };

    // Connect to the API host, which may differ from the page host (e.g. on Vercel).
    const apiUrl = new URL(API_ORIGIN || window.location.origin);
    const proto = apiUrl.protocol === "https:" ? "wss:" : "ws:";
    const ws = new WebSocket(`${proto}//${apiUrl.host}/api/__ws/rooms/${code}`);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({ type: "join", ...presenceRef.current }));
    };

    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data as string);
        if (msg.type === "state") {
          setMembers(msg.members as RoomMember[]);
        } else if (msg.type === "join" && msg.user_id !== userId) {
          callbacksRef.current?.onJoin?.(msg as RoomMember);
        } else if (msg.type === "leave" && msg.user_id !== userId) {
          callbacksRef.current?.onLeave?.(msg as RoomMember);
        }
      } catch {
        // ignore malformed frames
      }
    };

    ws.onerror = (e) => console.warn("[room-ws] error", e);

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [code, userId, userName]);

  const trackUpdate = useCallback(
    async (patch: Partial<Omit<RoomMember, "user_id" | "name" | "joined_at">>) => {
      presenceRef.current = { ...presenceRef.current, ...patch };
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "update", ...presenceRef.current }));
      }
    },
    [],
  );

  return { members, trackUpdate };
}
