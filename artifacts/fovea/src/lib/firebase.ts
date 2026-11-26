import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider } from "firebase/auth";

// Firebase web config for the "Fovea" project (Firebase console → Project settings →
// Your apps). These are public identifiers that ship in the browser bundle anyway, not
// secrets. VITE_FIREBASE_* env vars override them, e.g. to point at another project.
const config = {
  apiKey:
    (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined) ||
    "AIzaSyDYP7HM8cQ7fwzHQElKcWSCI8Lgp_0tWsw",
  authDomain:
    (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined) ||
    "fovea-14243.firebaseapp.com",
  projectId: (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined) || "fovea-14243",
  appId:
    (import.meta.env.VITE_FIREBASE_APP_ID as string | undefined) ||
    "1:675263924260:web:ab9959175e6436a806f0b1",
};

export const firebaseConfigured = Boolean(config.apiKey && config.authDomain && config.projectId);

export const auth = firebaseConfigured ? getAuth(initializeApp(config)) : null;

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });
