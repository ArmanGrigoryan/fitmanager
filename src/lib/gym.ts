import { z } from "zod";
import { db } from "@/lib/db";
import { attendanceAllowed, bookingWindow, canCancel, overlaps, sessionsFromTemplates, weekStart, weeklyLimitReached } from "@/lib/rules";

export class GymError extends Error {
  constructor(
    public code: "NOT_FOUND" | "NO_SUBSCRIPTION" | "TOO_EARLY" | "CLOSED" | "SESSION_CANCELLED" | "ALREADY_BOOKED" | "OVERLAP" | "WEEKLY_LIMIT" | "FULL" | "TOO_LATE" | "BAD_STATE" | "NOT_STARTED" | "FORBIDDEN" | "INVALID",
    public detail?: string,
  ) {
    super(code);
  }
}

const ACTIVE = ["BOOKED", "ATTENDED", "NO_SHOW"] as const; // bookings that use a spot

export async function getSettings() {
  return (await db.setting.findUnique({ where: { id: 1 } })) ?? { id: 1, bookAheadDays: 7, bookCloseMin: 15, cancelBeforeMin: 120 };
}

export async function activePlan(userId: string) {
  const sub = await db.subscription.findFirst({ where: { userId, status: "ACTIVE" }, include: { plan: true }, orderBy: { startedAt: "desc" } });
  return sub?.plan ?? null;
}

/**
 * Books a class for a member. Enforced here, on the server: active subscription, booking window, no double booking,
 * no overlapping classes, weekly allowance of the plan, and capacity (serialized per class and per member).
 */
export async function bookClass(userId: string, sessionId: string, now = new Date()) {
  const settings = await getSettings();
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"fit:user:" + userId}))`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"fit:session:" + sessionId}))`;

    const session = await tx.classSession.findUnique({ where: { id: sessionId } });
    if (!session) throw new GymError("NOT_FOUND");
    if (session.cancelled) throw new GymError("SESSION_CANCELLED");
    const sub = await tx.subscription.findFirst({ where: { userId, status: "ACTIVE" }, include: { plan: true }, orderBy: { startedAt: "desc" } });
    if (!sub) throw new GymError("NO_SUBSCRIPTION");
    const win = bookingWindow(now, session.startsAt, settings);
    if (win !== "OK") throw new GymError(win);

    const existing = await tx.booking.findUnique({ where: { sessionId_userId: { sessionId, userId } } });
    if (existing && existing.status !== "CANCELLED") throw new GymError("ALREADY_BOOKED");

    const mine = await tx.booking.findMany({ where: { userId, status: { in: [...ACTIVE] } }, include: { session: true } });
    if (mine.some((b) => !b.session.cancelled && overlaps(b.session, session))) throw new GymError("OVERLAP");
    const wk = weekStart(session.startsAt);
    const thisWeek = mine.filter((b) => !b.session.cancelled && weekStart(b.session.startsAt) === wk).length;
    if (weeklyLimitReached(sub.plan.classesPerWeek, thisWeek)) throw new GymError("WEEKLY_LIMIT", String(sub.plan.classesPerWeek));

    const booked = await tx.booking.count({ where: { sessionId, status: { in: [...ACTIVE] } } });
    if (booked >= session.capacity) throw new GymError("FULL");

    const booking = existing
      ? await tx.booking.update({ where: { id: existing.id }, data: { status: "BOOKED" } })
      : await tx.booking.create({ data: { sessionId, userId, status: "BOOKED" } });
    await tx.activityLog.create({ data: { actor: userId, action: "booking.created", entity: "Booking", entityId: booking.id, detail: `session ${sessionId}` } });
    return booking;
  });
}

export async function cancelBooking(userId: string, bookingId: string, now = new Date()) {
  const settings = await getSettings();
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: { session: true } });
  if (!b || b.userId !== userId) throw new GymError("NOT_FOUND");
  if (b.status !== "BOOKED") throw new GymError("BAD_STATE");
  if (!canCancel(now, b.session.startsAt, settings.cancelBeforeMin)) throw new GymError("TOO_LATE");
  await db.$transaction([
    db.booking.update({ where: { id: bookingId }, data: { status: "CANCELLED" } }),
    db.activityLog.create({ data: { actor: userId, action: "booking.cancelled", entity: "Booking", entityId: bookingId } }),
  ]);
}

/** Staff or the class's own trainer records attendance, but only after the class has started. */
export async function markAttendance(bookingId: string, status: "ATTENDED" | "NO_SHOW", actor: { email: string; trainerUserId?: string }, now = new Date()) {
  const b = await db.booking.findUnique({ where: { id: bookingId }, include: { session: { include: { trainer: true } } } });
  if (!b) throw new GymError("NOT_FOUND");
  if (actor.trainerUserId && b.session.trainer.userId !== actor.trainerUserId) throw new GymError("FORBIDDEN");
  if (b.status === "CANCELLED") throw new GymError("BAD_STATE");
  if (!attendanceAllowed(now, b.session.startsAt)) throw new GymError("NOT_STARTED");
  await db.$transaction([
    db.booking.update({ where: { id: bookingId }, data: { status } }),
    db.activityLog.create({ data: { actor: actor.email, action: `attendance.${status.toLowerCase()}`, entity: "Booking", entityId: bookingId } }),
  ]);
}

/** Creates the sessions of all active weekly templates for the next `days` days. Safe to run repeatedly. */
export async function generateSessions(days: number, actor: string, fromDate = new Date().toISOString().slice(0, 10)) {
  if (!Number.isInteger(days) || days < 1 || days > 60) throw new GymError("INVALID");
  const templates = await db.classTemplate.findMany({ where: { active: true }, include: { classType: true } });
  const planned = sessionsFromTemplates(templates.map((t) => ({ id: t.id, weekday: t.weekday, startMin: t.startMin, durationMin: t.classType.durationMin })), fromDate, days);
  const byId = new Map(templates.map((t) => [t.id, t]));
  const res = await db.classSession.createMany({
    data: planned.map((p) => {
      const t = byId.get(p.templateId)!;
      return { classTypeId: t.classTypeId, trainerId: t.trainerId, startsAt: p.startsAt, endsAt: p.endsAt, capacity: t.capacity };
    }),
    skipDuplicates: true,
  });
  await db.activityLog.create({ data: { actor, action: "sessions.generated", entity: "ClassSession", detail: `${res.count} new from ${fromDate} for ${days} days` } });
  return res.count;
}

/** Cancels a class and releases every member's booking. */
export async function cancelSession(sessionId: string, actor: string) {
  const s = await db.classSession.findUnique({ where: { id: sessionId } });
  if (!s) throw new GymError("NOT_FOUND");
  await db.$transaction([
    db.classSession.update({ where: { id: sessionId }, data: { cancelled: true } }),
    db.booking.updateMany({ where: { sessionId, status: "BOOKED" }, data: { status: "CANCELLED" } }),
    db.activityLog.create({ data: { actor, action: "session.cancelled", entity: "ClassSession", entityId: sessionId } }),
  ]);
}

export const enquiryInput = z.object({
  type: z.enum(["TRIAL", "MEMBERSHIP"]),
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  phone: z.string().trim().max(30).optional(),
  message: z.string().trim().max(500).optional(),
  planSlug: z.string().trim().max(40).optional(),
});

export async function createEnquiry(raw: unknown) {
  const p = enquiryInput.safeParse(raw);
  if (!p.success) throw new GymError("INVALID");
  const e = await db.enquiry.create({ data: { ...p.data, email: p.data.email.toLowerCase(), phone: p.data.phone || null, message: p.data.message || null, planSlug: p.data.planSlug || null } });
  await db.activityLog.create({ data: { actor: "visitor", action: "enquiry.created", entity: "Enquiry", entityId: e.id, detail: p.data.type } });
  return e;
}
