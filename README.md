# Fovea

A speed reader for books and articles, one word at a time.

## How it runs

- **Frontend:** React + Vite in `artifacts/fovea`, deployed by Vercel on every push to `main`
  (https://tryfovea.vercel.app).
- **Sign-in:** Firebase Authentication with Google (popup flow).
- **Data:** Cloud Firestore, read and written directly from the browser under
  `users/{uid}/…`. Long texts are stored in pieces under `documents/{id}/chunks`.
- **Reading rooms:** Firebase Realtime Database presence under `rooms/{code}/members`.
- **AI clean-up, summaries and quizzes:** Gemini through Firebase AI Logic (only signed-in
  users can call it).

There is no backend server. Access is enforced by the security rules in `firestore.rules`
and `database.rules.json` (Firebase project `fovea-14243`).

## Develop

```sh
pnpm install
pnpm dev        # http://localhost:3000
pnpm typecheck
```

`localhost` is an authorized sign-in domain in Firebase. A new deploy domain must be added in
Firebase console → Authentication → Settings → Authorized domains.

To change the security rules, edit the files and run `npx firebase-tools deploy --only firestore:rules,database`.
