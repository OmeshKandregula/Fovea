import { Router } from "express";
import { getUploadUrl, deleteObject } from "../lib/objectStorage";
import { requireAuth } from "../middlewares/requireAuth";

const router = Router();

// POST /api/storage/upload-url — get a presigned GCS upload URL
router.post("/storage/upload-url", requireAuth, async (req, res) => {
  const { name, size: _size, contentType } = req.body as { name: string; size: number; contentType: string };
  if (!name || !contentType) {
    res.status(400).json({ error: "name and contentType required" });
    return;
  }
  try {
    const result = await getUploadUrl(name, contentType);
    res.json(result);
  } catch (err) {
    req.log?.error({ err }, "Failed to get upload URL");
    res.status(500).json({ error: "Could not generate upload URL" });
  }
});

// DELETE /api/storage/files — delete a stored file
router.delete("/storage/files", requireAuth, async (req, res) => {
  const objectPath = (req.query.path as string) ?? req.body?.path;
  if (!objectPath) { res.status(204).end(); return; }
  await deleteObject(objectPath);
  res.status(204).end();
});

export default router;
