---
name: Fovea Supabase → Replit migration
description: Architecture decisions for the Fovea speed-reader app after replacing Supabase with Firebase Auth + Replit PostgreSQL + Object Storage + OpenAI.
---

# Fovea migration decisions

**Why:** Supabase removed; all services replaced with Replit-native equivalents.

## Auth — Firebase Auth (replaced Clerk; do NOT reintroduce Clerk)
- Frontend is hosted on Vercel, API on Replit, so auth must work cross-origin: no cookies.
- Firebase project: `fovea-14243`. Its public web config is hard-coded in
  `src/lib/firebase.ts` (VITE_FIREBASE_* env vars override).
  Google sign-in uses `signInWithPopup` (redirect flow loops on non-Firebase domains).
- `src/hooks/use-auth.ts` exposes `useAuth()` / `useSignOut()`; `src/lib/api.ts` sends
  `Authorization: Bearer <Firebase ID token>` on every request.
- Server: `middlewares/requireAuth.ts` verifies the token via `lib/firebaseAuth.ts`
  (google-auth-library + Google's public certs). Project ID defaults to fovea-14243
  (env `FIREBASE_PROJECT_ID` overrides). Each new frontend domain must be added in
  Firebase → Authentication → Settings → Authorized domains.

## Database — Replit PostgreSQL
- All user_id columns are TEXT (Firebase UIDs; older rows hold Clerk IDs), not UUID.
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
- Bearer-token auth (Firebase ID token), no cookies.
- WebSocket rooms at `/api/__ws/rooms/:code` — native `ws` package on the HTTP server.

## How to apply
- Any future auth changes: see requireAuth.ts and lib/firebaseAuth.ts in api-server.
- Any new DB tables: add via `executeSql`, add user_id TEXT column.

