import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { GymError, bookClass, cancelBooking, cancelSession, createEnquiry, generateSessions, markAttendance } from "@/lib/gym";

// Runs against the demo database (seeded). Test classes are created far in the future with `now` injected, so the real clock never interferes.
const emailDomain = "@fitmanager-test.example";
const at = (iso: string) => new Date(iso);
const ids: { hiit?: string; yoga?: string; nora?: string; basic?: string; premium?: string } = {};
const created: { sessions: string[]; users: string[] } = { sessions: [], users: [] };
let counter = 0;

const before = (s: { startsAt: Date }, hours = 24) => new Date(s.startsAt.getTime() - hours * 3_600_000);

async function makeSession(startsIso: string, mins = 60, capacity = 10) {
  const startsAt = at(startsIso);
  counter++;
  // unique per (classType, trainer, startsAt): use the class type that is free at this time
  const s = await db.classSession.create({ data: { classTypeId: counter % 2 ? ids.hiit! : ids.yoga!, trainerId: ids.nora!, startsAt, endsAt: new Date(startsAt.getTime() + mins * 60_000), capacity } });
  created.sessions.push(s.id);
  return s;
}
async function makeMember(planId: string, status: "ACTIVE" | "PAUSED" = "ACTIVE") {
  counter++;
  const u = await db.user.create({ data: { email: `m${counter}-${Date.now()}${emailDomain}`, name: `Test Member ${counter}`, passwordHash: "x", role: "MEMBER" } });
  await db.subscription.create({ data: { userId: u.id, planId, status } });
  created.users.push(u.id);
  return u;
}

beforeAll(async () => {
  ids.hiit = (await db.classType.findUniqueOrThrow({ where: { slug: "hiit" } })).id;
  ids.yoga = (await db.classType.findUniqueOrThrow({ where: { slug: "yoga" } })).id;
  ids.nora = (await db.trainer.findUniqueOrThrow({ where: { slug: "nora" } })).id;
  ids.basic = (await db.plan.findUniqueOrThrow({ where: { slug: "basic" } })).id; // 2 classes per week
  ids.premium = (await db.plan.findUniqueOrThrow({ where: { slug: "premium" } })).id; // unlimited
});
afterAll(async () => {
  await db.booking.deleteMany({ where: { userId: { in: created.users } } });
  await db.classSession.deleteMany({ where: { id: { in: created.sessions } } });
  await db.subscription.deleteMany({ where: { userId: { in: created.users } } });
  await db.user.deleteMany({ where: { id: { in: created.users } } });
  await db.enquiry.deleteMany({ where: { email: { endsWith: emailDomain } } });
  await db.classSession.deleteMany({ where: { startsAt: { gte: at("2031-07-01T00:00:00Z"), lt: at("2031-07-20T00:00:00Z") } } });
  await db.$disconnect();
});

describe("booking window and subscription", () => {
  it("books inside the window and rejects too early and too late bookings", async () => {
    const s = await makeSession("2031-06-06T18:00:00.000Z"); // Friday 18:00
    const m = await makeMember(ids.premium!);
    await expect(bookClass(m.id, s.id, at("2031-05-29T17:59:00.000Z"))).rejects.toMatchObject({ code: "TOO_EARLY" }); // more than 7 days ahead
    await expect(bookClass(m.id, s.id, at("2031-06-06T17:50:00.000Z"))).rejects.toMatchObject({ code: "CLOSED" }); // inside the last 15 minutes
    expect((await bookClass(m.id, s.id, before(s))).status).toBe("BOOKED");
  });
  it("needs an active subscription", async () => {
    const s = await makeSession("2031-06-06T19:30:00.000Z");
    const paused = await makeMember(ids.premium!, "PAUSED");
    await expect(bookClass(paused.id, s.id, before(s))).rejects.toMatchObject({ code: "NO_SUBSCRIPTION" });
  });
  it("cannot book a cancelled class or an unknown class", async () => {
    const s = await makeSession("2031-06-06T21:00:00.000Z");
    await cancelSession(s.id, "test");
    const m = await makeMember(ids.premium!);
    await expect(bookClass(m.id, s.id, before(s))).rejects.toMatchObject({ code: "SESSION_CANCELLED" });
    await expect(bookClass(m.id, "nope", before(s))).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("capacity", () => {
  it("rejects a second booking when the class is full, and a cancellation frees the spot", async () => {
    const s = await makeSession("2031-06-07T10:00:00.000Z", 60, 1); // capacity 1
    const a = await makeMember(ids.premium!);
    const b = await makeMember(ids.premium!);
    const first = await bookClass(a.id, s.id, before(s));
    await expect(bookClass(b.id, s.id, before(s))).rejects.toMatchObject({ code: "FULL" });
    await cancelBooking(a.id, first.id, before(s));
    expect((await bookClass(b.id, s.id, before(s))).status).toBe("BOOKED");
  });
  it("never exceeds the capacity under simultaneous bookings", async () => {
    const s = await makeSession("2031-06-07T12:00:00.000Z", 60, 2);
    const members = await Promise.all([1, 2, 3, 4].map(() => makeMember(ids.premium!)));
    const results = await Promise.allSettled(members.map((m) => bookClass(m.id, s.id, before(s))));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(2);
    expect((results.filter((r) => r.status === "rejected") as PromiseRejectedResult[]).every((r) => r.reason instanceof GymError && r.reason.code === "FULL")).toBe(true);
    expect(await db.booking.count({ where: { sessionId: s.id, status: "BOOKED" } })).toBe(2);
  });
});

describe("member rules", () => {
  it("rejects booking the same class twice and overlapping classes, but allows back-to-back", async () => {
    const a = await makeSession("2031-06-08T09:00:00.000Z", 60); // Sunday 09:00-10:00
    const overlapping = await makeSession("2031-06-08T09:30:00.000Z", 60);
    const backToBack = await makeSession("2031-06-08T10:00:00.000Z", 60);
    const m = await makeMember(ids.premium!);
    await bookClass(m.id, a.id, before(a));
    await expect(bookClass(m.id, a.id, before(a))).rejects.toMatchObject({ code: "ALREADY_BOOKED" });
    await expect(bookClass(m.id, overlapping.id, before(a))).rejects.toMatchObject({ code: "OVERLAP" });
    expect((await bookClass(m.id, backToBack.id, before(a))).status).toBe("BOOKED");
  });
  it("enforces the weekly allowance of the plan (basic = 2 per week) per Monday-Sunday week", async () => {
    const m = await makeMember(ids.basic!);
    const w1a = await makeSession("2031-06-09T07:00:00.000Z"); // week of Mon 9 June
    const w1b = await makeSession("2031-06-10T07:00:00.000Z");
    const w1c = await makeSession("2031-06-11T07:00:00.000Z");
    const w2 = await makeSession("2031-06-16T07:00:00.000Z"); // next week
    const week1Now = at("2031-06-08T06:00:00.000Z");
    await bookClass(m.id, w1a.id, week1Now);
    await bookClass(m.id, w1b.id, week1Now);
    await expect(bookClass(m.id, w1c.id, week1Now)).rejects.toMatchObject({ code: "WEEKLY_LIMIT" });
    expect((await bookClass(m.id, w2.id, at("2031-06-10T06:00:00.000Z"))).status).toBe("BOOKED"); // a new week starts counting from zero
  });
  it("a member can rebook a class after cancelling it", async () => {
    const s = await makeSession("2031-06-12T18:00:00.000Z");
    const m = await makeMember(ids.premium!);
    const b = await bookClass(m.id, s.id, before(s));
    await cancelBooking(m.id, b.id, before(s));
    expect((await bookClass(m.id, s.id, before(s))).status).toBe("BOOKED");
    expect(await db.booking.count({ where: { sessionId: s.id, userId: m.id } })).toBe(1);
  });
});

describe("cancellation", () => {
  it("is allowed until two hours before the class and rejected later", async () => {
    const s = await makeSession("2031-06-13T18:00:00.000Z");
    const m = await makeMember(ids.premium!);
    const b = await bookClass(m.id, s.id, before(s));
    await expect(cancelBooking(m.id, b.id, at("2031-06-13T16:30:00.000Z"))).rejects.toMatchObject({ code: "TOO_LATE" });
    await cancelBooking(m.id, b.id, at("2031-06-13T15:59:00.000Z"));
    expect((await db.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("CANCELLED");
  });
  it("members cannot cancel somebody else's booking", async () => {
    const s = await makeSession("2031-06-14T18:00:00.000Z");
    const a = await makeMember(ids.premium!);
    const b = await makeMember(ids.premium!);
    const booking = await bookClass(a.id, s.id, before(s));
    await expect(cancelBooking(b.id, booking.id, before(s))).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("cancelling a class releases every booking", async () => {
    const s = await makeSession("2031-06-15T18:00:00.000Z");
    const m = await makeMember(ids.premium!);
    await bookClass(m.id, s.id, before(s));
    await cancelSession(s.id, "test");
    expect(await db.booking.count({ where: { sessionId: s.id, status: "BOOKED" } })).toBe(0);
  });
});

describe("attendance", () => {
  it("can only be recorded after the class starts; the class's own trainer can do it, other trainers cannot", async () => {
    const s = await makeSession("2031-06-20T18:00:00.000Z");
    const m = await makeMember(ids.premium!);
    const b = await bookClass(m.id, s.id, at("2031-06-19T08:00:00.000Z"));
    await expect(markAttendance(b.id, "ATTENDED", { email: "owner@x" }, at("2031-06-20T17:59:00.000Z"))).rejects.toMatchObject({ code: "NOT_STARTED" });
    const noraUser = await db.trainer.findUniqueOrThrow({ where: { id: ids.nora! } });
    await expect(markAttendance(b.id, "ATTENDED", { email: "other@x", trainerUserId: "someone-else" }, at("2031-06-20T18:05:00.000Z"))).rejects.toMatchObject({ code: "FORBIDDEN" });
    await markAttendance(b.id, "ATTENDED", { email: "trainer@x", trainerUserId: noraUser.userId! }, at("2031-06-20T18:05:00.000Z"));
    expect((await db.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("ATTENDED");
  });
});

describe("timetable generation and enquiries", () => {
  it("generates sessions from weekly templates and is safe to repeat", async () => {
    const first = await generateSessions(14, "test", "2031-07-01");
    expect(first).toBeGreaterThan(0);
    expect(await generateSessions(14, "test", "2031-07-01")).toBe(0); // nothing new the second time
    await expect(generateSessions(0, "test")).rejects.toMatchObject({ code: "INVALID" });
  });
  it("stores a trial enquiry and validates input", async () => {
    const e = await createEnquiry({ type: "TRIAL", name: "Trial Person", email: `trial${emailDomain}`, message: "Can I try a class?" });
    expect(e.handled).toBe(false);
    await expect(createEnquiry({ type: "TRIAL", name: "X", email: "nope" })).rejects.toMatchObject({ code: "INVALID" });
  });
});
