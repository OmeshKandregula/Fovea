import { useSyncExternalStore } from "react";
import { onAuthStateChanged, signOut as firebaseSignOut } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useStore } from "@/lib/store";
import { useChaptersStore } from "@/lib/chaptersCloud";

export type AuthUser = { id: string; email: string | undefined; name: string | undefined };

type AuthState = { user: AuthUser | null; loading: boolean };

// The library is cached in localStorage. Remember whose it is, and clear it when a
// different account (or nobody) is signed in, so one person's books never show up
// for another on a shared device.
const OWNER_KEY = "fovea-owner";
function readOwner(): string | null {
  try { return localStorage.getItem(OWNER_KEY); } catch { return null; }
}
function writeOwner(uid: string | null) {
  try {
    if (uid) localStorage.setItem(OWNER_KEY, uid);
    else localStorage.removeItem(OWNER_KEY);
  } catch { /* storage unavailable */ }
}

// One shared listener for the whole app. The state object only changes when Firebase
// reports a new user, so `user` stays referentially stable between renders.
let state: AuthState = { user: null, loading: auth !== null };
const listeners = new Set<() => void>();

if (auth) {
  onAuthStateChanged(auth, (u) => {
    const uid = u?.uid ?? null;
    if (uid !== readOwner()) {
      useStore.getState().resetUserData();
      useChaptersStore.setState({ byDoc: {} });
      writeOwner(uid);
    }
    state = {
      user: u
        ? { id: u.uid, email: u.email ?? undefined, name: u.displayName ?? undefined }
        : null,
      loading: false,
    };
    listeners.forEach((l) => l());
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useAuth() {
  return useSyncExternalStore(subscribe, () => state);
}

export function useSignOut() {
  return { signOut: () => (auth ? firebaseSignOut(auth) : Promise.resolve()) };
}
