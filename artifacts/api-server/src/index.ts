import { createServer } from "http";
import { WebSocketServer, WebSocket } from "ws";
import app from "./app";
import { logger } from "./lib/logger";

const rawPort = process.env["PORT"];
if (!rawPort) throw new Error("PORT environment variable is required.");
const port = Number(rawPort);
if (Number.isNaN(port) || port <= 0) throw new Error(`Invalid PORT: "${rawPort}"`);

const server = createServer(app);

// ── Rooms WebSocket (presence) ─────────────────────────────────────────────
// Rooms are keyed by a short code. Each member tracks their reading state.
type RoomMember = {
  user_id: string;
  name: string;
  reading: boolean;
  joined_at: number;
  doc_id?: string;
  doc_title?: string;
  progress?: number;
};
const rooms = new Map<string, Map<string, { ws: WebSocket; member: RoomMember }>>();

const wss = new WebSocketServer({ server });

wss.on("connection", (ws, req) => {
  const url = req.url ?? "";
  const match = url.match(/\/api\/__ws\/rooms\/([^/?]+)/);
  if (!match) { ws.close(1008, "Invalid path"); return; }

  const code = match[1];
  if (!rooms.has(code)) rooms.set(code, new Map());
  const room = rooms.get(code)!;
  let userId: string | null = null;

  const broadcast = () => {
    const members = [...room.values()].map((e) => e.member);
    const msg = JSON.stringify({ type: "state", members });
    room.forEach(({ ws: client }) => {
      if (client.readyState === WebSocket.OPEN) client.send(msg);
    });
  };

  ws.on("message", (data) => {
    try {
      const msg = JSON.parse(data.toString()) as { type: string } & RoomMember;
      const { type, ...memberData } = msg;
      if (type === "join" || type === "update") {
        userId = memberData.user_id;
        room.set(userId, { ws, member: memberData });
        if (type === "join") {
          room.forEach(({ ws: client }, uid) => {
            if (uid !== userId && client.readyState === WebSocket.OPEN) {
              client.send(JSON.stringify({ type: "join", ...memberData }));
            }
          });
        }
        broadcast();
      }
    } catch {
      // ignore bad frames
    }
  });

  ws.on("close", () => {
    if (!userId) return;
    const entry = room.get(userId);
    room.delete(userId);
    if (room.size === 0) {
      rooms.delete(code);
    } else {
      if (entry) {
        room.forEach(({ ws: client }) => {
          if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify({ type: "leave", ...entry.member }));
          }
        });
      }
      broadcast();
    }
  });

  // Send current state to the new joiner immediately
  broadcast();
});

server.listen(port, (err?: Error) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }
  logger.info({ port }, "Server listening");
});
