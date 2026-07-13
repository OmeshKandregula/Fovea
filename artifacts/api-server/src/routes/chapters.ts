import { Router } from "express";
import { pool } from "../lib/db";
import { requireAuth, type AuthRequest } from "../middlewares/requireAuth";

const router = Router();

// GET /api/documents/:id/chapters
router.get("/documents/:id/chapters", requireAuth, async (req, res) => {
  const { id } = req.params;
  const { rows } = await pool.query(
    `SELECT id, document_id, title, chapter_number, start_position, end_position,
            word_count, detection_method, is_in_queue, queue_order, is_bookmarked,
            status, completed_at
     FROM chapters WHERE document_id = $1 ORDER BY chapter_number`,
    [id],
  );
  res.json(rows);
});

// POST /api/documents/:id/chapters/bulk — insert detected chapters
router.post("/documents/:id/chapters/bulk", requireAuth, async (req, res) => {
  const { userId } = req as AuthRequest;
  const { id: documentId } = req.params;
  const { chapters } = req.body as { chapters: any[] };
  if (!chapters?.length) { res.json([]); return; }

  const placeholders = chapters.map((_, i) => {
    const b = i * 12;
    return `($${b+1},$${b+2},$${b+3},$${b+4},$${b+5},$${b+6},$${b+7},$${b+8},$${b+9},$${b+10},$${b+11},$${b+12})`;
  }).join(",");

  const vals: unknown[] = [];
  for (const c of chapters) {
    vals.push(
      documentId, userId, c.title, c.chapter_number, c.start_position, c.end_position,
      c.word_count, c.detection_method, c.queue_order, c.is_in_queue ?? true,
      c.is_bookmarked ?? false, c.status ?? "not_started",
    );
  }

  const { rows } = await pool.query(
    `INSERT INTO chapters (document_id, user_id, title, chapter_number, start_position, end_position,
       word_count, detection_method, queue_order, is_in_queue, is_bookmarked, status)
     VALUES ${placeholders} RETURNING *`,
    vals,
  );
  res.status(201).json(rows.sort((a: any, b: any) => a.chapter_number - b.chapter_number));
});

// PATCH /api/chapters/:id
router.patch("/chapters/:id", requireAuth, async (req, res) => {
  const { id } = req.params;
  const allowed = ["title","chapter_number","is_in_queue","queue_order","is_bookmarked","status","completed_at","start_position","end_position","word_count"];
  const sets: string[] = [];
  const vals: unknown[] = [id];
  let idx = 2;
  for (const key of allowed) {
    if (key in req.body) {
      sets.push(`${key} = $${idx++}`);
      vals.push(req.body[key]);
    }
  }
  if (sets.length === 0) { res.json({}); return; }
  await pool.query(`UPDATE chapters SET ${sets.join(", ")} WHERE id = $1`, vals);
  res.json({ ok: true });
});

// DELETE /api/chapters/bulk — delete multiple chapters by ids
router.delete("/chapters/bulk", requireAuth, async (req, res) => {
  const { ids } = req.body as { ids: string[] };
  if (!ids?.length) { res.status(204).end(); return; }
  await pool.query("DELETE FROM chapters WHERE id = ANY($1::uuid[])", [ids]);
  res.status(204).end();
});

// POST /api/chapter-sessions
router.post("/chapter-sessions", requireAuth, async (req, res) => {
  const { userId } = req as AuthRequest;
  const { chapter_id, started_at, ended_at, words_read, avg_wpm, completion_percentage } = req.body;
  await pool.query(
    `INSERT INTO chapter_sessions (chapter_id, user_id, started_at, ended_at, words_read, avg_wpm, completion_percentage)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [chapter_id, userId, started_at, ended_at, words_read, avg_wpm, completion_percentage],
  );
  res.status(201).json({ ok: true });
});

export default router;
