# PROJECT_STATUS – 10 FitManager

**Status:** complete except the limitations below.

## Links
- Repo: https://github.com/ArmanGrigoryan/fitmanager (branch `main`)
- Live demo: https://fitmanager-bay.vercel.app (Vercel Hobby + Neon free Postgres, eu-central-1)
- Demo logins (fake): `owner@fitmanager.demo`, `trainer@fitmanager.demo`, `member@fitmanager.demo`, password `demo1234`

## Architecture
Same foundation as 01-09 plus member accounts: roles OWNER / TRAINER / MEMBER (`src/lib/session.ts`: `requireUser` for staff, `requireMember` for members, both enforced on the server; login redirects by role). Domain: Plan (weekly allowance), Subscription (demo status), Trainer, ClassType, ClassTemplate (weekly), ClassSession, Booking, Enquiry, Setting (booking rules). Pure rules in `src/lib/rules.ts`; `src/lib/gym.ts` books inside a transaction with advisory locks per member and per class. A DB CHECK keeps class capacity positive and end after start.

## Verified (actually run)
- `npx vitest run`: 25 passed (booking window early/late, cancellation deadline, capacity and occupancy, Monday-Sunday weekly allowance, overlap/back-to-back, attendance only after start, timetable generation from templates; integration: too early / closed / no subscription / cancelled class / unknown class, full class rejected and cancel frees the spot, 4 simultaneous bookings for 2 places -> exactly 2, already booked, overlapping class rejected, basic plan 2 per week and a new week starts from zero, rebooking after cancel reuses the booking row, cancel too late, cannot cancel someone else's booking, cancelling a class releases bookings, attendance only after start and only for the class's own trainer, generation is idempotent, enquiry validation).
- Playwright e2e locally: 5 passed (owner creates a Basic member; member logs in and lands on the account page, cannot open staff pages, books and cancels a class; a full class shows "Full" without a Book button; trainer records attendance for an already-started own class and cannot open owner pages; visitor enquiry shows up for the owner and can be marked handled; signed-out redirects and robots; EN/NL/FR homepages).
- Playwright e2e against the production URL: 5 passed.
- `npm run build`, `npx tsc --noEmit`, `npx eslint src prisma` clean; `node scripts/check-i18n.mjs` ok.
- A test-infrastructure lesson: timestamp columns hold UTC wall-clock, so the e2e SQL helper sends timestamps without an offset (otherwise a local timezone shifted a test class by hours).

## Known limitations
- No payments/emails/waiting list/self-registration. The weekly-limit and booking-window rules are covered by integration tests rather than by the browser e2e.
- Class types, trainers and weekly templates are managed through the seed (the UI can generate sessions, cancel classes and edit plans/rules, not create types or templates).
- Accessibility audit / Lighthouse not run; layouts not screenshot-reviewed.
- Demo and production share one Neon database; `npx prisma db seed` resets it. E2E runs create and remove their own `e2e-*` members and test classes.

## Next action
Project 11 (GaragePro).
