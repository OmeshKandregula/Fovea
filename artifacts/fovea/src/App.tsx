import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  ClerkProvider,
  SignIn,
  SignUp,
  useUser,
} from "@clerk/react";
import { dark } from "@clerk/themes";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppShell } from "@/components/AppShell";
import { useCloudHydrate } from "@/lib/cloud";
import Index from "./pages/Index.tsx";
import Library from "./pages/Library.tsx";
import Reader from "./pages/Reader.tsx";
import Stats from "./pages/Stats.tsx";
import Settings from "./pages/Settings.tsx";
import Rooms from "./pages/Rooms.tsx";
import NotFound from "./pages/NotFound.tsx";

const queryClient = new QueryClient();

const clerkPubKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string;

// REQUIRED — empty in dev (intentional), auto-set in prod. Do NOT gate on NODE_ENV.
const clerkProxyUrl = import.meta.env.VITE_CLERK_PROXY_URL as string | undefined;

const basePath = (import.meta.env.BASE_URL ?? "/").replace(/\/$/, "");

function stripBase(path: string): string {
  return basePath && path.startsWith(basePath)
    ? path.slice(basePath.length) || "/"
    : path;
}

const clerkAppearance = {
  baseTheme: dark,
  cssLayerName: "clerk",
  options: {
    logoPlacement: "inside" as const,
    logoLinkUrl: basePath || "/",
    logoImageUrl: `${window.location.origin}${basePath}/logo.svg`,
  },
  variables: {
    colorPrimary: "hsl(38 90% 55%)",
    colorForeground: "hsl(240 10% 88%)",
    colorMutedForeground: "hsl(240 5% 52%)",
    colorDanger: "hsl(0 72% 51%)",
    colorBackground: "hsl(240 17% 4%)",
    colorInput: "hsl(240 12% 11%)",
    colorInputForeground: "hsl(240 10% 88%)",
    colorNeutral: "hsl(240 5% 30%)",
    fontFamily: "'Inter', system-ui, sans-serif",
    borderRadius: "0.5rem",
  },
  elements: {
    rootBox: "w-full flex justify-center",
    cardBox:
      "bg-[hsl(240_12%_8%)] rounded-xl w-[440px] max-w-full overflow-hidden shadow-2xl border border-[hsl(240_5%_18%)]",
    card: "!shadow-none !border-0 !bg-transparent !rounded-none",
    footer: "!shadow-none !border-0 !bg-transparent !rounded-none",
    headerTitle: "text-[hsl(240_10%_88%)]",
    headerSubtitle: "text-[hsl(240_5%_52%)]",
    socialButtonsBlockButtonText: "text-[hsl(240_10%_88%)]",
    formFieldLabel: "text-[hsl(240_5%_60%)]",
    footerActionLink: "text-[hsl(38_90%_55%)]",
    footerActionText: "text-[hsl(240_5%_52%)]",
    dividerText: "text-[hsl(240_5%_42%)]",
    identityPreviewEditButton: "text-[hsl(38_90%_55%)]",
    formFieldSuccessText: "text-green-400",
    alertText: "text-[hsl(240_10%_88%)]",
    socialButtonsBlockButton:
      "border-[hsl(240_5%_22%)] bg-[hsl(240_12%_11%)] hover:bg-[hsl(240_12%_16%)]",
    formButtonPrimary:
      "bg-[hsl(38_90%_55%)] hover:bg-[hsl(38_90%_48%)] text-black font-semibold",
    formFieldInput:
      "bg-[hsl(240_12%_11%)] border-[hsl(240_5%_22%)] text-[hsl(240_10%_88%)]",
    footerAction: "!bg-transparent",
    dividerLine: "bg-[hsl(240_5%_18%)]",
    alert: "bg-[hsl(240_12%_11%)]",
    otpCodeFieldInput:
      "bg-[hsl(240_12%_11%)] border-[hsl(240_5%_22%)] text-[hsl(240_10%_88%)]",
    formFieldRow: "",
    main: "",
    logoBox: "mb-1",
  },
};

// ── Auth pages ──────────────────────────────────────────────────────────────

function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-screen grid md:grid-cols-[1fr_420px] bg-background text-foreground overflow-hidden">
      <EditorialPanel />
      <div
        className="flex flex-col items-center justify-center overflow-y-auto py-8"
        style={{ background: "hsl(240 12% 6%)", borderLeft: "1px solid hsl(240 5% 14%)" }}
      >
        {children}
      </div>
    </div>
  );
}

function SignInPage() {
  return (
    <AuthLayout>
      <SignIn
        routing="path"
        path={`${basePath}/sign-in`}
        signUpUrl={`${basePath}/sign-up`}
      />
    </AuthLayout>
  );
}

function SignUpPage() {
  return (
    <AuthLayout>
      <SignUp
        routing="path"
        path={`${basePath}/sign-up`}
        signInUrl={`${basePath}/sign-in`}
      />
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

// ── App routes ───────────────────────────────────────────────────────────────

function AppRoutes() {
  const { user, isLoaded } = useUser();
  const location = useLocation();
  useCloudHydrate(user?.id);

  if (!isLoaded) {
    return (
      <div className="min-h-screen grid place-items-center text-muted-foreground">
        Loading…
      </div>
    );
  }

  return (
    <Routes>
      <Route path="/sign-in/*" element={<SignInPage />} />
      <Route path="/sign-up/*" element={<SignUpPage />} />
      <Route
        path="/*"
        element={
          user ? (
            <AppShell>
              <Routes>
                <Route path="/" element={<Index />} />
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

function ClerkProviderWithRoutes() {
  const navigate = useNavigate();
  return (
    <ClerkProvider
      publishableKey={clerkPubKey!}
      proxyUrl={clerkProxyUrl}
      appearance={clerkAppearance}
      signInUrl={`${basePath}/sign-in`}
      signUpUrl={`${basePath}/sign-up`}
      routerPush={(to) => navigate(stripBase(to))}
      routerReplace={(to) => navigate(stripBase(to), { replace: true })}
    >
      <AppRoutes />
    </ClerkProvider>
  );
}

function MissingClerkKey() {
  return (
    <div className="min-h-screen grid place-items-center p-6 text-center text-muted-foreground">
      <div>
        <p className="text-foreground font-semibold mb-2">Sign-in isn't configured</p>
        <p className="text-sm">
          Set <code>VITE_CLERK_PUBLISHABLE_KEY</code> in this deployment's environment and redeploy.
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
        {clerkPubKey ? <ClerkProviderWithRoutes /> : <MissingClerkKey />}
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
