import { Router } from "express";
import { pool } from "../lib/db";
import { requireAuth, type AuthRequest } from "../middlewares/requireAuth";

const router = Router();

// GET /api/documents — list user's documents
router.get("/documents", requireAuth, async (req, res) => {
  const { userId } = req as AuthRequest;
  const { rows } = await pool.query(
    `SELECT id, title, author, cleaned_content, content, cover_url, source_url,
            format, storage_path, word_count, position, last_read_at, summary, quiz, created_at
     FROM documents WHERE user_id = $1
     ORDER BY last_read_at DESC NULLS LAST, created_at DESC`,
    [userId],
  );
  res.json(rows);
});

// POST /api/documents — create document
router.post("/documents", requireAuth, async (req, res) => {
  const { userId } = req as AuthRequest;
  const { title, author, text, cleaned_content, cover_url, source_url, format, storage_path, word_count } = req.body;
  const { rows } = await pool.query(
    `INSERT INTO documents (user_id, title, author, content, cleaned_content, cover_url, source_url, format, storage_path, word_count)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     RETURNING *`,
    [userId, title, author ?? null, text ?? "", cleaned_content ?? null, cover_url ?? null, source_url ?? null, format ?? "text", storage_path ?? null, word_count ?? 0],
  );
  res.status(201).json(rows[0]);
});

// PATCH /api/documents/:id — update document fields
router.patch("/documents/:id", requireAuth, async (req, res) => {
  const { userId } = req as AuthRequest;
  const { id } = req.params;
  const allowed = ["title", "position", "last_read_at", "summary", "quiz", "cleaned_content", "word_count", "storage_path"];
  const sets: string[] = [];
  const vals: unknown[] = [userId, id];
  let idx = 3;
  for (const key of allowed) {
    if (key in req.body) {
      sets.push(`${key} = $${idx++}`);
      vals.push(req.body[key]);
    }
  }
  if (sets.length === 0) { res.json({}); return; }
  const { rows } = await pool.query(
    `UPDATE documents SET ${sets.join(", ")} WHERE user_id = $1 AND id = $2 RETURNING *`,
    vals,
  );
  res.json(rows[0] ?? {});
});

// DELETE /api/documents/:id — delete document
router.delete("/documents/:id", requireAuth, async (req, res) => {
  const { userId } = req as AuthRequest;
  const { id } = req.params;
  await pool.query("DELETE FROM documents WHERE user_id = $1 AND id = $2", [userId, id]);
  res.status(204).end();
});

// GET /api/hydrate — bulk-load initial data for Zustand store
router.get("/hydrate", requireAuth, async (req, res) => {
  const { userId } = req as AuthRequest;
  const [docsRes, sessRes, streakRes, profRes] = await Promise.all([
    pool.query(
      `SELECT id, title, author, cleaned_content, content, cover_url, source_url,
              format, storage_path, word_count, position, last_read_at, summary, quiz, created_at
       FROM documents WHERE user_id = $1 ORDER BY last_read_at DESC NULLS LAST`,
      [userId],
    ),
    pool.query(
      `SELECT id, document_id, started_at, ended_at, words_read, avg_wpm
       FROM reading_sessions WHERE user_id = $1 ORDER BY started_at DESC LIMIT 200`,
      [userId],
    ),
    pool.query("SELECT date, words_read FROM streak_history WHERE user_id = $1", [userId]),
    pool.query("SELECT streak_count, streak_freezes, last_read_date FROM profiles WHERE user_id = $1", [userId]),
  ]);
  res.json({
    documents: docsRes.rows,
    sessions: sessRes.rows,
    streakHistory: streakRes.rows,
    profile: profRes.rows[0] ?? null,
  });
});

export default router;
