import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getDatabase } from "firebase/database";

// Firebase web config for the "Fovea" project (Firebase console → Project settings →
// Your apps). These are public identifiers that ship in the browser bundle anyway, not
// secrets: access to data is controlled by the security rules in firestore.rules and
// database.rules.json. VITE_FIREBASE_* env vars override them, e.g. for another project.
const env = import.meta.env as Record<string, string | undefined>;
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY || "AIzaSyDYP7HM8cQ7fwzHQElKcWSCI8Lgp_0tWsw",
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || "fovea-14243.firebaseapp.com",
  projectId: env.VITE_FIREBASE_PROJECT_ID || "fovea-14243",
  appId: env.VITE_FIREBASE_APP_ID || "1:675263924260:web:ab9959175e6436a806f0b1",
  databaseURL: env.VITE_FIREBASE_DATABASE_URL || "https://fovea-14243-default-rtdb.firebaseio.com",
};

export const firebaseConfigured = Boolean(config.apiKey && config.authDomain && config.projectId);

export const app = initializeApp(config);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const rtdb = getDatabase(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

/** UID of the signed-in user; throws if nobody is signed in. */
export function currentUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("Not signed in");
  return uid;
}
