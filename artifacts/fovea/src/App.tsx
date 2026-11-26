import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { signInWithPopup } from "firebase/auth";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppShell } from "@/components/AppShell";
import { useCloudHydrate } from "@/lib/cloud";
import { auth, firebaseConfigured, googleProvider } from "@/lib/firebase";
import { useAuth } from "@/hooks/use-auth";
import Home from "./pages/Home.tsx";
import Library from "./pages/Library.tsx";
import Reader from "./pages/Reader.tsx";
import Stats from "./pages/Stats.tsx";
import Settings from "./pages/Settings.tsx";
import Rooms from "./pages/Rooms.tsx";
import NotFound from "./pages/NotFound.tsx";

const queryClient = new QueryClient();

const basePath = (import.meta.env.BASE_URL ?? "/").replace(/\/$/, "");

// ── Auth pages ──────────────────────────────────────────────────────────────────────────────

function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-screen grid md:grid-cols-[1fr_420px] bg-background text-foreground overflow-hidden">
      <EditorialPanel />
      <div
        className="flex flex-col items-center justify-center overflow-y-auto py-8 px-6"
        style={{ background: "hsl(240 12% 6%)", borderLeft: "1px solid hsl(240 5% 14%)" }}
      >
        {children}
      </div>
    </div>
  );
}

function signInErrorMessage(code: string | undefined): string {
  switch (code) {
    case "auth/popup-blocked":
      return "Your browser blocked the sign-in window. Allow popups for this site and try again.";
    case "auth/unauthorized-domain":
      return "This site's domain isn't authorized in Firebase yet (Authentication → Settings → Authorized domains).";
    case "auth/operation-not-allowed":
      return "Google sign-in isn't enabled in Firebase yet (Authentication → Sign-in method).";
    case "auth/network-request-failed":
      return "Couldn't reach Google. Check your connection and try again.";
    default:
      return "Sign-in failed. Please try again.";
  }
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function SignInPage() {
  const { user } = useAuth();
  const location = useLocation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Return to the exact page that required sign-in, including ?query (room invites) and #hash.
  const fromLoc = (location.state as { from?: { pathname?: string; search?: string; hash?: string } } | null)?.from;
  const from = fromLoc?.pathname ? `${fromLoc.pathname}${fromLoc.search ?? ""}${fromLoc.hash ?? ""}` : "/";

  // Once Firebase reports a signed-in user, leave the sign-in page.
  if (user) return <Navigate to={from} replace />;

  async function continueWithGoogle() {
    if (!auth) return;
    setBusy(true);
    setError(null);
    try {
      // A popup (not a redirect) keeps working when the site isn't on Firebase's own
      // domain, e.g. a .vercel.app address.
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
        setError(signInErrorMessage(code));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <div className="w-full max-w-[360px]">
        <img src={`${basePath}/logo.svg`} alt="" className="h-10 w-10 mb-6" />
        <h1 className="font-display text-3xl mb-2" style={{ color: "hsl(240 10% 88%)" }}>
          Sign in to Fovea
        </h1>
        <p className="text-sm mb-8" style={{ color: "hsl(240 5% 52%)" }}>
          Your library, progress and streak sync across devices.
        </p>
        <button
          type="button"
          onClick={continueWithGoogle}
          disabled={busy}
          className="w-full flex items-center justify-center gap-3 rounded-lg px-4 py-3 text-sm font-medium transition-colors disabled:opacity-60"
          style={{
            background: "hsl(240 12% 11%)",
            border: "1px solid hsl(240 5% 22%)",
            color: "hsl(240 10% 88%)",
          }}
        >
          <GoogleIcon />
          {busy ? "Waiting for Google…" : "Continue with Google"}
        </button>
        {error && (
          <p role="alert" className="mt-4 text-sm" style={{ color: "hsl(0 72% 60%)" }}>
            {error}
          </p>
        )}
      </div>
    </AuthLayout>
  );
}

function EditorialPanel() {
  return (
    <div className="hidden md:block relative overflow-hidden" style={{ background: "hsl(240 12% 5%)" }}>
      <div
        className="absolute"
        style={{
          width: "70%", height: "70%", top: "15%", left: "15%", borderRadius: "50%",
          background: "radial-gradient(circle, hsl(38 90% 55% / 0.12) 0%, hsl(38 90% 55% / 0.02) 50%, transparent 70%)",
        }}
      />
      <svg viewBox="0 0 600 800" className="absolute inset-0 w-full h-full">
        <defs>
          <linearGradient id="lg1" x1="0" x2="1">
            <stop offset="0%" stopColor="hsl(240 10% 88%)" stopOpacity="0" />
            <stop offset="50%" stopColor="hsl(240 10% 88%)" stopOpacity="0.35" />
            <stop offset="100%" stopColor="hsl(240 10% 88%)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {Array.from({ length: 24 }).map((_, i) => (
          <line
            key={i} x1={80} y1={150 + i * 22} x2={520 - (i % 5) * 30} y2={150 + i * 22}
            stroke={i === 11 ? "hsl(38 90% 55%)" : "url(#lg1)"}
            strokeWidth={i === 11 ? 1.5 : 1}
            opacity={i === 11 ? 1 : 0.5}
            style={i === 11 ? { filter: "drop-shadow(0 0 6px hsl(38 90% 55% / 0.6))" } : undefined}
          />
        ))}
        <circle cx="300" cy="392" r="4" fill="hsl(38 90% 55%)" style={{ filter: "drop-shadow(0 0 8px hsl(38 90% 55% / 0.8))" }} />
      </svg>
      <div
        className="font-display absolute left-12 bottom-12 italic leading-[0.85] opacity-[0.07]"
        style={{ fontSize: "120px", letterSpacing: "-0.05em", color: "hsl(240 10% 88%)" }}
      >
        read<br />well
      </div>
      <div className="font-mono absolute top-8 right-8 text-[11px] tracking-[0.3em]" style={{ color: "hsl(240 5% 42%)" }}>
        EST. 2026 · NO. 001
      </div>
    </div>
  );
}

// ── App routes ─────────────────────────────────────────────────────────────────────────────

function AppRoutes() {
  const { user, loading } = useAuth();
  const location = useLocation();
  useCloudHydrate(user?.id);

  if (loading) {
    return (
      <div className="min-h-screen grid place-items-center text-muted-foreground">
        Loading…
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/sign-in/*" element={<SignInPage />} />
      <Route path="/sign-up/*" element={<Navigate to="/sign-in" replace />} />
      <Route
        path="/*"
        element={
          user ? (
            <AppShell>
              <Routes>
                <Route path="/" element={<Home />} />
                <Route path="/library" element={<Library />} />
                <Route path="/read/:id" element={<Reader />} />
                <Route path="/stats" element={<Stats />} />
                <Route path="/rooms" element={<Rooms />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="/auth" element={<Navigate to="/" replace />} />
                <Route path="*" element={<NotFound />} />
              </Routes>
            </AppShell>
          ) : (
            <Navigate to="/sign-in" replace state={{ from: location }} />
          )
        }
      />
    </Routes>
  );
}

function MissingFirebaseConfig() {
  return (
    <div className="min-h-screen grid place-items-center p-6 text-center text-muted-foreground">
      <div>
        <p className="text-foreground font-semibold mb-2">Sign-in isn't configured</p>
        <p className="text-sm">
          Set <code>VITE_FIREBASE_API_KEY</code>, <code>VITE_FIREBASE_AUTH_DOMAIN</code>,{" "}
          <code>VITE_FIREBASE_PROJECT_ID</code> and <code>VITE_FIREBASE_APP_ID</code> in this
          deployment's environment and redeploy.
        </p>
      </div>
    </div>
  );
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        {firebaseConfigured ? <AppRoutes /> : <MissingFirebaseConfig />}
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
