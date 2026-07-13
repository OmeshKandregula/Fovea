import { Storage } from "@google-cloud/storage";

const storage = new Storage(); // Replit sidecar auth (ADC)
const bucketId = process.env.DEFAULT_OBJECT_STORAGE_BUCKET_ID ?? "";
const privateDir = (process.env.PRIVATE_OBJECT_DIR ?? "uploads").replace(/^\//, "");

export async function getUploadUrl(
  fileName: string,
  contentType: string,
): Promise<{ uploadUrl: string; objectPath: string }> {
  const safe = fileName.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-60);
  const objectName = `${privateDir}/${crypto.randomUUID()}-${safe}`;
  const file = storage.bucket(bucketId).file(objectName);
  const [uploadUrl] = await file.getSignedUrl({
    version: "v4",
    action: "write",
    expires: Date.now() + 15 * 60 * 1000,
    contentType,
  });
  return { uploadUrl, objectPath: `/objects/${objectName}` };
}

export async function deleteObject(objectPath: string): Promise<void> {
  if (!objectPath || !bucketId) return;
  const objectName = objectPath.replace(/^\/objects\//, "");
  try {
    await storage.bucket(bucketId).file(objectName).delete({ ignoreNotFound: true });
  } catch {
    // Best-effort deletion
  }
}
