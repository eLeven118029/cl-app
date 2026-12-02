# CL

Web app (PWA, mobile first) for badminton groups: create sessions, sign up, lock the list, close the session and split court + shuttle costs evenly, pay by VietQR.

Product docs (Vietnamese): [docs/CO_CHE_CL.md](docs/CO_CHE_CL.md) (rules, source of truth) and [docs/UX_CL.md](docs/UX_CL.md) (flows, screens, decision log). Read both before changing behaviour.

## Stack

- Next.js 15 (App Router, all pages are client components) + TypeScript
- [Konsta UI](https://konstaui.com) on Tailwind 4: iOS look on iPhone, Material on Android
- Supabase: Postgres + row level security, Google sign-in, Storage (shuttle photos)
- Vercel hosting

## Run locally

```bash
npm install
cp .env.example .env.local   # fill URL + anon key from Supabase > Project Settings > API
npm run dev                  # http://localhost:3000
npm test                     # money + VietQR unit tests
```

Add `http://localhost:3000/**` to Supabase > Authentication > URL Configuration > Redirect URLs to sign in locally.

## Database

Schema, RLS policies and the guest RPCs are in `supabase/migrations/`. Apply new files in order in the Supabase SQL editor (or `supabase db push`). Never edit an applied migration; add a new one.

Security lives in the database: every table has RLS. Guests (not signed in) only reach data through `security definer` functions keyed by a session/poll `public_token` (`public_session`, `guest_register`, `guest_cancel`, `guest_claim_paid`, `public_poll`, `guest_vote`).

## Layout

```
src/
  app/
    (app)/            signed-in area with bottom tabs
      buoi/           sessions: list, create, detail, close (chot), collect (thu-tien), log (nhat-ky)
      team/           members, courts & shuttles, invite link
      toi/            my debts, history, bank account
      vote/moi/       create a schedule poll
    b/[token]/        public session page for guests
    v/[token]/        public poll page (members and guests)
    moi/[token]/      team invite
    login/, auth/callback/, chinh-sach/ (privacy)
  components/         shared UI (QR sheet, courts editor, tab bar...)
  lib/
    money.ts          pure money rules (tested in money.test.ts)
    vietqr.ts         VietQR payload
    session.ts        session loading + close logic
    app-context.tsx   signed-in user, teams, current team
supabase/migrations/  SQL schema
```

## Money rules (summary)

- Everyone on the locked list plus walk-ins pays the same, present or not.
- Shuttles: sum(qty x tube price / 12) / people. Courts: sum(court prices) / people. Each rounded up to 500đ; the remainder goes to the host.
- Court price comes from the venue's time-slot table (`courtPrice` handles a court spanning two slots).
- Shuttle prices are snapshotted per session, so changing the team price never rewrites past sessions.
- Payments: payer claims ("Tôi đã chuyển"), host confirms. Reopening a session keeps confirmed payments; the difference becomes "still owed" or "host refunds".
