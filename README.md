# TaskLens Hack — Mira, cotiza y reserva un pro

**Sube una foto del daño, describe el problema y recibe una cotización AI con precio y pasos — con el feed actualizándose en vivo.**

Built for **Supabase Builder Day · San Salvador (Dec 10)**. Uses **Supabase Database + Auth + Storage + Realtime** for real reads/writes (not just the client import) + **OpenAI** (`gpt-4o-mini`, Codex / platform.openai.com credits) for the quote. No Meta APIs, no old docs — fresh code written for this event.

Live demo: set `NEXT_PUBLIC_APP_URL` after deploying to Vercel · Repo: https://github.com/Lappsnet/Tasklens-Hack

## 60-second pitch

Una fuga, un enchufe quemado, una chapa trabada: hoy cotizar significa llamar, esperar la visita y pagar por adelantado sin garantía. TaskLens Hack invierte el flujo — **foto + voz/texto → cotización AI inmediata → reporte guardado → feed en vivo**. El hogar ve el precio antes de la visita; el pro ve demanda real verificada; todo queda registrado.

## How Supabase is used (the part judges check)

Four Supabase functions, each with a real read/write in code — `grep` it after cloning:

| Function | Where | What it does |
|---|---|---|
| **Database** (Postgres + RLS) | `app/api/repairs/route.ts:60` `db.from("repairs").insert(...)`, `app/page.tsx:68` `db.from("repairs").select(...)` | `repairs` table stores title/description/category/photo path/`quote_json`/price range/status. Zod-validated server insert via service role; public read + owner read policies in `supabase/migration.sql`. |
| **Auth** (magic link) | `app/page.tsx:44` `sb.auth.signInWithOtp`, `sb.auth.getUser`, `onAuthStateChange` · `app/auth/callback/route.ts:28` `exchangeCodeForSession` · `middleware.ts:20` session refresh | Passwordless login. Cookie session (`@supabase/ssr`) is read server-side in `POST /api/repairs` to stamp `user_id`. No passwords stored. |
| **Storage** (private bucket) | `app/page.tsx:90` `sb.storage.from("repairs").upload(...)` · `app/api/repairs/route.ts:86` `createSignedUrl(...)` | Photos go to the private `repairs` bucket with random names; clients only ever see 1-hour signed URLs. `image/jpeg|png|webp` only. |
| **Realtime** (live feed) | `app/page.tsx:76` `sb.channel("repairs-feed").on("postgres_changes", {table:"repairs"})` + 5 s polling fallback | Every INSERT broadcasts instantly; the feed prepends without refresh. Publication added in migration (`alter publication supabase_realtime add table repairs`). |

### Request flow (full loop)

```
browser
  │ 1. magic link ──────────────► Supabase Auth ──► cookie session (ssr)
  │ 2. photo ───────────────────► Supabase Storage (private "repairs")
  │ 3. POST /api/repairs ───────► OpenAI gpt-4o-mini ──► Quote JSON (Zod)
  │ 4. POST /api/match ─────────► Database read (pros) ──► top-3 + reasons
  │ 5. POST /api/jobs book ─────► Database insert (jobs booked, escrow held)
  │                                + job_events row
  │ 6. advance ×3 ──────────────► booked→en_route→in_progress→pending_verify
  │                                (409 on illegal jumps, events appended)
  │ 7. verify ──────────────────► OpenAI verdict ──► pass: completed + captured
  │                                                   review: stays pending
  │ 8. rate ────────────────────► ratings insert + rated event
  └──◄── signed URLs + rows ─────┴──► Realtime ──► repairs + job_events live
```

### Data model

```
auth.users (Supabase-managed)
    │ 1 ─ ∞
    ▼
repairs
  id uuid PK · user_id uuid FK → auth.users
  title text · description text · category text
  photo_url text (storage path) · quote_json jsonb
  price_min_usd int · price_max_usd int
  status text default 'quoted' · created_at timestamptz

storage bucket: repairs (private, signed URLs only)
realtime: repairs + jobs + job_events (INSERT broadcasts)
RLS: public read (voting demo) + owner read; writes via service role only.
Jobs: booked→en_route→in_progress→pending_verify→completed (409 otherwise),
escrow mock held→captured only on pass verdict. Pros: 12 seeded SV pros.
```

Files: `supabase/migration.sql` then `supabase/migration2.sql` — run both in the SQL editor.

File: `supabase/migration.sql` — paste it into the Supabase SQL editor and all of the above exists in one click.

### Security (why this is safe to vote on)

- Server-only keys (`SUPABASE_SERVICE_ROLE_KEY`, `OPENAI_API_KEY`) never leave the server; only `NEXT_PUBLIC_*` ships to the browser.
- Zod validates every POST body; amounts come from the AI/server row, never the client.
- Storage is private; uploads limited to images; random object names; 1 h signed URLs.
- RLS default-deny; no direct client inserts — the API writes with the service role after validating the session.

## AI (OpenAI, not Meta)

`lib/quote.ts:20` — `aiQuote()` calls `https://api.openai.com/v1` with `gpt-4o-mini` (override via `OPENAI_MODEL`), `response_format: json_object`, Zod-validated with a deterministic mock fallback when `OPENAI_API_KEY` is missing so the page and voting work with zero keys. Funded by Codex / platform.openai.com credits.

## Setup (5 commands)

```sh
cp .env.example .env.local   # fill NEXT_PUBLIC_SUPABASE_URL, ANON_KEY, SERVICE_ROLE, OPENAI_API_KEY
npm install
npm run typecheck
npm run dev                  # http://localhost:3000
# supabase: run supabase/migration.sql in the SQL editor, add http://localhost:3000/auth/callback to Auth redirect URLs
```

Deploy (Vercel):

```sh
vercel --prod   # set the same 4 env vars in the dashboard, redeploy
```

## Env vars

| Var | Used by | Secret? |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | browser client, Auth, Realtime | public |
| `SUPABASE_SERVICE_ROLE_KEY` | API inserts, signed URLs | **yes — server only** |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | `lib/quote.ts` | **yes — server only** |
| `NEXT_PUBLIC_APP_URL` | metadata, Auth redirect | no |
| `STORAGE_BUCKET` | `repairs` | no |

## Commits

Frequent small commits (per Builder Day rules) — init → auth+db → storage+realtime → AI quote → README/diagrams. Each commit builds (`npm run build`).
