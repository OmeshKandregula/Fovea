// Thin fetch wrapper pointing to the API server at /api
// VITE_API_BASE_URL lets Vercel (or any external host) point at the Replit backend
export const API_ORIGIN = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/$/, "");
const BASE = `${API_ORIGIN}/api`;

// The Clerk session cookie only lives on the frontend's domain, so a cross-origin API
// (e.g. Vercel frontend -> Replit backend) never sees it. Send the session token as a
// Bearer header instead; clerkMiddleware accepts either.
async function authHeader(): Promise<Record<string, string>> {
  try {
    const token = await (window as any).Clerk?.session?.getToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

async function request(method: string, path: string, body?: unknown): Promise<Response> {
  const headers: Record<string, string> = await authHeader();
  if (body !== undefined) headers["Content-Type"] = "application/json";
  return fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export const api = {
  get: (path: string) => request("GET", path),
  post: (path: string, body?: unknown) => request("POST", path, body),
  patch: (path: string, body?: unknown) => request("PATCH", path, body),
  delete: (path: string, body?: unknown) => request("DELETE", path, body),
};

/** Upload a file to GCS via presigned URL. Returns the objectPath for storage. */
export async function uploadFile(file: File, contentType: string): Promise<string> {
  const urlRes = await api.post("/storage/upload-url", {
    name: file.name,
    size: file.size,
    contentType,
  });
  if (!urlRes.ok) throw new Error("Failed to get upload URL");
  const { uploadUrl, objectPath } = await urlRes.json();

  const uploadRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: file,
  });
  if (!uploadRes.ok) throw new Error("File upload failed");

  return objectPath as string;
}
