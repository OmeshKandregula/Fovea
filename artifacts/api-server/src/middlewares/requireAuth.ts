import type { Request, Response, NextFunction } from "express";
import { verifyFirebaseToken } from "../lib/firebaseAuth";
import { logger } from "../lib/logger";

export interface AuthRequest extends Request {
  userId: string;
}

// Expects "Authorization: Bearer <Firebase ID token>" from the frontend.
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  try {
    (req as AuthRequest).userId = await verifyFirebaseToken(token);
  } catch (err) {
    logger.warn({ err }, "Rejected auth token");
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  next();
}
