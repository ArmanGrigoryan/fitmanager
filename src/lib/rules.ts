// Pure gym rules (no database access) so they are easy to test. Times are gym-local wall-clock stored as UTC instants.

export type Window = "OK" | "TOO_EARLY" | "CLOSED";

/** Booking window: opens `aheadDays` before the class and closes `closeMin` minutes before it starts. */
export function bookingWindow(now: Date, startsAt: Date, rules: { bookAheadDays: number; bookCloseMin: number }): Window {
  const opens = startsAt.getTime() - rules.bookAheadDays * 86_400_000;
  const closes = startsAt.getTime() - rules.bookCloseMin * 60_000;
  if (now.getTime() < opens) return "TOO_EARLY";
  if (now.getTime() > closes) return "CLOSED";
  return "OK";
}

/** Members can cancel until `cancelBeforeMin` minutes before the class. */
export function canCancel(now: Date, startsAt: Date, cancelBeforeMin: number): boolean {
  return now.getTime() <= startsAt.getTime() - cancelBeforeMin * 60_000;
}

export const spotsLeft = (capacity: number, booked: number) => Math.max(0, capacity - booked);

/** Monday (UTC) of the week containing the date, as YYYY-MM-DD. Weeks run Monday to Sunday. */
export function weekStart(d: Date): string {
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day));
  return monday.toISOString().slice(0, 10);
}

/** Weekly class allowance: null = unlimited. */
export function weeklyLimitReached(limit: number | null, bookedThatWeek: number): boolean {
  return limit != null && bookedThatWeek >= limit;
}

export type Span = { startsAt: Date; endsAt: Date };
/** Two classes overlap when each starts before the other ends (back-to-back is fine). */
export function overlaps(a: Span, b: Span): boolean {
  return a.startsAt < b.endsAt && b.startsAt < a.endsAt;
}

/** Attendance can only be recorded once the class has started. */
export function attendanceAllowed(now: Date, startsAt: Date): boolean {
  return now.getTime() >= startsAt.getTime();
}

export type Template = { id: string; weekday: number; startMin: number; durationMin: number };

/** Sessions the weekly templates produce for `days` days starting at `fromDate` (YYYY-MM-DD, inclusive). */
export function sessionsFromTemplates(templates: Template[], fromDate: string, days: number): { templateId: string; startsAt: Date; endsAt: Date }[] {
  const out: { templateId: string; startsAt: Date; endsAt: Date }[] = [];
  const base = new Date(`${fromDate}T00:00:00.000Z`).getTime();
  for (let i = 0; i < days; i++) {
    const day = new Date(base + i * 86_400_000);
    for (const t of templates.filter((x) => x.weekday === day.getUTCDay())) {
      const startsAt = new Date(day.getTime() + t.startMin * 60_000);
      out.push({ templateId: t.id, startsAt, endsAt: new Date(startsAt.getTime() + t.durationMin * 60_000) });
    }
  }
  return out.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
}

/** Occupancy percentage of booked spots over capacity, rounded. */
export function occupancyPct(capacity: number, booked: number): number {
  return capacity === 0 ? 0 : Math.round((Math.min(booked, capacity) / capacity) * 100);
}
