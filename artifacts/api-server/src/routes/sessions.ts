import { Router } from "express";
import { pool } from "../lib/db";
import { requireAuth, type AuthRequest } from "../middlewares/requireAuth";

const router = Router();

const todayKey = () => new Date().toISOString().slice(0, 10);

// GET /api/sessions
router.get("/sessions", requireAuth, async (req, res) => {
  const { userId } = req as AuthRequest;
  const { rows } = await pool.query(
    `SELECT id, document_id, started_at, ended_at, words_read, avg_wpm
     FROM reading_sessions WHERE user_id = $1 ORDER BY started_at DESC LIMIT 200`,
    [userId],
  );
  res.json(rows);
});

// POST /api/sessions — record a reading session + update streak
router.post("/sessions", requireAuth, async (req, res) => {
  const { userId } = req as AuthRequest;
  const { document_id, started_at, ended_at, words_read, avg_wpm } = req.body;

  // Insert session
  await pool.query(
    `INSERT INTO reading_sessions (user_id, document_id, started_at, ended_at, words_read, avg_wpm)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [userId, document_id, started_at, ended_at, words_read, avg_wpm],
  );

  // Upsert streak_history
  const day = todayKey();
  await pool.query(
    `INSERT INTO streak_history (user_id, date, words_read) VALUES ($1,$2,$3)
     ON CONFLICT (user_id, date) DO UPDATE SET words_read = streak_history.words_read + $3`,
    [userId, day, words_read],
  );

  // Ensure profile exists
  await pool.query(
    `INSERT INTO profiles (user_id) VALUES ($1) ON CONFLICT DO NOTHING`,
    [userId],
  );

  // Update streak count
  const { rows: [prof] } = await pool.query(
    "SELECT streak_count, streak_freezes, last_read_date FROM profiles WHERE user_id = $1",
    [userId],
  );
  if (prof) {
    let count = prof.streak_count as number;
    let freezes = prof.streak_freezes as number;
    const last = prof.last_read_date ? String(prof.last_read_date).slice(0, 10) : null;
    if (last !== day) {
      if (last) {
        const diff = Math.floor(
          (new Date(day).getTime() - new Date(last).getTime()) / 86400000,
        );
        if (diff === 1) {
          count += 1;
        } else if (diff > 1) {
          if (freezes > 0) { freezes -= 1; count += 1; } else count = 1;
        }
      } else {
        count = 1;
      }
      await pool.query(
        "UPDATE profiles SET streak_count=$1, streak_freezes=$2, last_read_date=$3 WHERE user_id=$4",
        [count, freezes, day, userId],
      );
    }
  }

  res.status(201).json({ ok: true });
});

export default router;
