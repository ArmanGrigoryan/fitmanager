import { describe, expect, it } from "vitest";
import { attendanceAllowed, bookingWindow, canCancel, occupancyPct, overlaps, sessionsFromTemplates, spotsLeft, weekStart, weeklyLimitReached } from "./rules";

const start = new Date("2030-01-10T18:00:00.000Z"); // Thursday 18:00
const rules = { bookAheadDays: 7, bookCloseMin: 15 };

describe("booking window", () => {
  it("is closed to early bookings more than 7 days ahead", () => {
    expect(bookingWindow(new Date("2030-01-03T17:59:00.000Z"), start, rules)).toBe("TOO_EARLY");
    expect(bookingWindow(new Date("2030-01-03T18:00:00.000Z"), start, rules)).toBe("OK");
  });
  it("closes 15 minutes before the class and after it has started", () => {
    expect(bookingWindow(new Date("2030-01-10T17:45:00.000Z"), start, rules)).toBe("OK");
    expect(bookingWindow(new Date("2030-01-10T17:46:00.000Z"), start, rules)).toBe("CLOSED");
    expect(bookingWindow(new Date("2030-01-10T18:30:00.000Z"), start, rules)).toBe("CLOSED");
  });
});

describe("cancellation deadline", () => {
  it("members can cancel until two hours before the class", () => {
    expect(canCancel(new Date("2030-01-10T16:00:00.000Z"), start, 120)).toBe(true);
    expect(canCancel(new Date("2030-01-10T16:01:00.000Z"), start, 120)).toBe(false);
  });
});

describe("capacity and occupancy", () => {
  it("never reports negative spots", () => {
    expect(spotsLeft(12, 5)).toBe(7);
    expect(spotsLeft(12, 15)).toBe(0);
  });
  it("computes the occupancy percentage", () => {
    expect(occupancyPct(12, 9)).toBe(75);
    expect(occupancyPct(10, 14)).toBe(100);
    expect(occupancyPct(0, 0)).toBe(0);
  });
});

describe("weekly allowance", () => {
  it("weeks run Monday to Sunday", () => {
    expect(weekStart(new Date("2030-01-10T18:00:00.000Z"))).toBe("2030-01-07"); // Thursday -> Monday
    expect(weekStart(new Date("2030-01-13T23:00:00.000Z"))).toBe("2030-01-07"); // Sunday belongs to the same week
    expect(weekStart(new Date("2030-01-14T00:00:00.000Z"))).toBe("2030-01-14");
  });
  it("enforces a limit but not for unlimited plans", () => {
    expect(weeklyLimitReached(2, 1)).toBe(false);
    expect(weeklyLimitReached(2, 2)).toBe(true);
    expect(weeklyLimitReached(null, 99)).toBe(false);
  });
});

describe("overlap", () => {
  const a = { startsAt: new Date("2030-01-10T18:00:00Z"), endsAt: new Date("2030-01-10T19:00:00Z") };
  it("detects overlap and allows back-to-back classes", () => {
    expect(overlaps(a, { startsAt: new Date("2030-01-10T18:30:00Z"), endsAt: new Date("2030-01-10T19:30:00Z") })).toBe(true);
    expect(overlaps(a, { startsAt: new Date("2030-01-10T19:00:00Z"), endsAt: new Date("2030-01-10T20:00:00Z") })).toBe(false);
    expect(overlaps(a, { startsAt: new Date("2030-01-10T17:00:00Z"), endsAt: new Date("2030-01-10T18:00:00Z") })).toBe(false);
  });
});

describe("attendance", () => {
  it("can only be recorded after the class has started", () => {
    expect(attendanceAllowed(new Date("2030-01-10T17:59:00.000Z"), start)).toBe(false);
    expect(attendanceAllowed(new Date("2030-01-10T18:00:00.000Z"), start)).toBe(true);
  });
});

describe("generating sessions from weekly templates", () => {
  const templates = [{ id: "t1", weekday: 1, startMin: 18 * 60, durationMin: 60 }, { id: "t2", weekday: 4, startMin: 7 * 60 + 30, durationMin: 45 }]; // Monday 18:00, Thursday 07:30
  it("creates one session per matching weekday in the range, sorted by time", () => {
    const s = sessionsFromTemplates(templates, "2030-01-07", 14); // Mon 7 Jan .. Sun 20 Jan
    expect(s.map((x) => x.startsAt.toISOString())).toEqual([
      "2030-01-07T18:00:00.000Z", "2030-01-10T07:30:00.000Z", "2030-01-14T18:00:00.000Z", "2030-01-17T07:30:00.000Z",
    ]);
    expect(s[1].endsAt.toISOString()).toBe("2030-01-10T08:15:00.000Z");
  });
  it("returns nothing when no template matches", () => expect(sessionsFromTemplates([{ id: "x", weekday: 0, startMin: 600, durationMin: 60 }], "2030-01-07", 6)).toEqual([]));
});
