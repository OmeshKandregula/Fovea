import { OAuth2Client } from "google-auth-library";

// Firebase ID tokens are signed with Google's "securetoken" keys. Verifying them only
// needs the public certs and the Firebase project ID, so no service-account secret.
const CERTS_URL =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

const client = new OAuth2Client();
let certCache: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getCerts(): Promise<Record<string, string>> {
  if (certCache && certCache.expiresAt > Date.now()) return certCache.certs;
  const res = await fetch(CERTS_URL);
  if (!res.ok) throw new Error(`Failed to fetch Firebase certs: HTTP ${res.status}`);
  const certs = (await res.json()) as Record<string, string>;
  const maxAge = Number(/max-age=(\d+)/.exec(res.headers.get("cache-control") ?? "")?.[1] ?? 3600);
  certCache = { certs, expiresAt: Date.now() + maxAge * 1000 };
  return certs;
}

/** Verifies a Firebase ID token and returns the user's Firebase UID. Throws if invalid. */
export async function verifyFirebaseToken(token: string): Promise<string> {
  // Public project ID of the "Fovea" Firebase project; must match the frontend config.
  const projectId = process.env.FIREBASE_PROJECT_ID || "fovea-14243";

  const ticket = await client.verifySignedJwtWithCertsAsync(
    token,
    await getCerts(),
    projectId,
    [`https://securetoken.google.com/${projectId}`],
  );
  const uid = ticket.getPayload()?.sub;
  if (!uid) throw new Error("Token has no subject");
  return uid;
}
