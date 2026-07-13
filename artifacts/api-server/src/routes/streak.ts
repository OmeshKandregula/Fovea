import { Router } from "express";
import { pool } from "../lib/db";
import { requireAuth, type AuthRequest } from "../middlewares/requireAuth";

const router = Router();

// GET /api/streak
router.get("/streak", requireAuth, async (req, res) => {
  const { userId } = req as AuthRequest;
  await pool.query(
    `INSERT INTO profiles (user_id) VALUES ($1) ON CONFLICT DO NOTHING`,
    [userId],
  );
  const [profRes, histRes] = await Promise.all([
    pool.query("SELECT * FROM profiles WHERE user_id = $1", [userId]),
    pool.query("SELECT date, words_read FROM streak_history WHERE user_id = $1", [userId]),
  ]);
  const prof = profRes.rows[0] ?? { streak_count: 0, streak_freezes: 1, last_read_date: null };
  const history: Record<string, number> = {};
  histRes.rows.forEach((r: any) => { history[String(r.date).slice(0, 10)] = r.words_read; });
  res.json({ ...prof, history });
});

export default router;
