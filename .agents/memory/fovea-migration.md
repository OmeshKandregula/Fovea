---
name: Fovea Supabase → Replit migration
description: Architecture decisions for the Fovea speed-reader app after replacing Supabase with Clerk + Replit PostgreSQL + Object Storage + OpenAI.
---

# Fovea migration decisions

**Why:** Supabase removed; all services replaced with Replit-native equivalents.

## Auth — Clerk
- Use `import.meta.env.VITE_CLERK_PUBLISHABLE_KEY` directly in ClerkProvider. Do NOT use `publishableKeyFromHost` from `@clerk/react/internal` — it creates a second React instance and breaks all Clerk hooks.
- ClerkProvider must live inside BrowserRouter; use `ClerkProviderWithRoutes` component that calls `useNavigate()`.
- Add `@clerk/react` and `@clerk/shared` to vite dedupe list (`resolve.dedupe`).
- Add `@layer theme, base, clerk, components, utilities;` before `@import 'tailwindcss'` in index.css.
- Use `tailwindcss({ optimize: false })` in vite config (required for Clerk themes in prod).
- `VITE_CLERK_PROXY_URL` is intentionally empty in dev; populated automatically in prod.
- Server-side: use `@clerk/express` with `clerkMiddleware()` + `getAuth(req)` for userId extraction.

## Database — Replit PostgreSQL
- All user_id columns are TEXT (Clerk IDs), not UUID.
- Pool created with `pg` directly (no ORM).
- Tables: documents, reading_sessions, streak_history, profiles, chapters, chapter_sessions.

## File storage — Replit Object Storage (GCS)
- Flow: POST /api/storage/upload-url → PUT to GCS presigned URL directly from browser.
- `@google-cloud/storage` with Replit sidecar auth (ADC) — no explicit credentials.
- File upload is best-effort; app functions without stored files (text is extracted client-side).

## AI — OpenAI via Replit AI Integrations
- Model: `gpt-4o-mini` (not gpt-5.4-mini).
- Endpoints: POST /api/ai/clean, /api/ai/summarize, /api/ai/quiz.

## API structure
- api-server at `/api`, fovea at `/`; browser fetches `/api/...` same-origin.
- Cookie-based auth (no Bearer tokens).
- WebSocket rooms at `/api/__ws/rooms/:code` — native `ws` package on the HTTP server.

## How to apply
- Any future Clerk auth changes: update `clerkMiddleware` options in api-server/src/app.ts.
- Any new DB tables: add via `executeSql`, add user_id TEXT column.
- Never re-import `@clerk/react/internal` in frontend code.
