# FitManager – gym membership and class management demo

A demo gym website with membership plans, a public class timetable, member accounts that book and cancel classes, and a staff area for owners and trainers. **Fictional business, demo data only.**
Languages: English (default), Dutch, French (`/en`, `/nl`, `/fr`).

## What it does
- **Visitors:** plans and facilities, a 7-day class timetable with places left, trainer profiles, and a trial/membership enquiry form.
- **Members (log in at `/en/login`):** book and cancel classes from the timetable and see upcoming classes, recent attendance, membership status and the classes left this week at `/en/account`.
- **Rules enforced on the server when booking:** active (demo) subscription; booking window (opens 7 days before, closes 15 minutes before the class); no double booking and no overlapping classes; the plan's weekly allowance (Mon-Sun week; Basic 2, Standard 4, Premium unlimited); **class capacity**, serialized per class and per member so simultaneous requests can never exceed it. Cancelling is allowed until 2 hours before (settings are editable by the owner); cancelling frees the spot.
- **Staff area (`/en/admin`):** the **owner** sees the dashboard (active members, class occupancy for the next 7 days, attendance trend for the last 14 days, membership revenue estimate from demo subscriptions), classes and attendance, members (create a member and enrol them in a demo plan, pause/resume/cancel the subscription), plans (price, weekly allowance), enquiries, the weekly timetable (generate the next 14 days of classes, idempotent) and booking rules, and the activity log. **Trainers** only see their own classes and can record attendance for them, and only after a class has started.
- Subscriptions and revenue are **demo status only**: no payments are taken.

## Stack
Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · PostgreSQL + Prisma 7 · Auth.js (credentials, roles OWNER / TRAINER / MEMBER) · Zod · Vitest · Playwright

## Setup
```bash
npm install
cp .env.example .env        # fill DATABASE_URL, DIRECT_URL, AUTH_SECRET
npx prisma migrate deploy   # create tables
npx prisma db seed          # demo data (this also RESETS the database)
npm run dev
```
Local PostgreSQL option: `docker run -e POSTGRES_PASSWORD=pw -p 5432:5432 postgres:16`, then use `postgresql://postgres:pw@localhost:5432/postgres` for both URLs.

Demo logins (fake accounts, password `demo1234`): `owner@fitmanager.demo` (owner), `trainer@fitmanager.demo` (trainer Nora), `member@fitmanager.demo` (member, Standard plan).
**Reset the demo:** `npm run db:seed` wipes everything and recreates the demo data.

## Tests
```bash
npm test                    # unit + integration tests (integration tests use the database in .env)
npm run build && npx playwright test   # end-to-end workflow (BASE_URL=... to test a deployment; e2e also uses DIRECT_URL for set-up)
node scripts/check-i18n.mjs # EN/NL/FR dictionaries have identical keys
```

## Deployment (free tier)
Vercel (Hobby) + Neon (free Postgres). Set `DATABASE_URL` (pooled), `DIRECT_URL`, `AUTH_SECRET`, `AUTH_TRUST_HOST=true`, `NEXT_PUBLIC_SITE_URL` in the Vercel project settings, then deploy.

## SEO and privacy notes
Unique titles/descriptions, canonical + hreflang, Open Graph, `sitemap.xml`, `robots.txt`, Schema.org JSON-LD (`ExerciseGym` with opening hours, `ItemList` of offers, `Event` for upcoming classes); no invented address, rating or phone. Login, account and admin pages are `noindex` where private, disallowed in robots and not in the sitemap. Technical SEO does not guarantee rankings.
Collected data: name and email for members, optional phone/message for enquiries. Attendance is recorded per class. No payment or health data. The privacy page is a placeholder to replace before real use.

## Simulated / simplified
- No emails, no payments, no member self-registration (the owner creates members; visitors use the enquiry form). No waiting list.
- Class times are gym-local wall-clock stored as UTC (no timezone/DST handling). Class types and trainers are edited in the seed, not in the UI.
