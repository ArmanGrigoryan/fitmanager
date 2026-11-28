"use server";

import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { GymError, cancelSession, generateSessions, markAttendance } from "@/lib/gym";
import { requireUser } from "@/lib/session";

// Every mutation re-checks the session on the server. Hiding buttons in the UI is not authorization.

async function log(actor: string, action: string, entity: string, entityId?: string, detail?: string) {
  await db.activityLog.create({ data: { actor, action, entity, entityId, detail } });
}

/** Owner or the class's own trainer. Errors come back to the page as ?err=CODE. */
export async function attendanceAction(lang: string, bookingId: string, status: "ATTENDED" | "NO_SHOW", backDate: string) {
  const user = await requireUser(lang);
  try {
    await markAttendance(bookingId, status, { email: user.email, trainerUserId: user.role === "TRAINER" ? user.id : undefined });
  } catch (e) {
    if (e instanceof GymError) redirect(`/${lang}/admin/sessions?date=${backDate}&err=${e.code}`);
    throw e;
  }
  revalidatePath(`/${lang}/admin`, "layout");
}

export async function cancelClassAction(lang: string, sessionId: string) {
  const user = await requireUser(lang, ["OWNER"]);
  await cancelSession(sessionId, user.email);
  revalidatePath(`/${lang}`, "layout");
}

const memberSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  password: z.string().min(8).max(100),
  planId: z.string().min(1),
});

/** Owner creates a member account and enrols them in a (demo) plan in one step. */
export async function createMemberAction(lang: string, formData: FormData) {
  const user = await requireUser(lang, ["OWNER"]);
  const p = memberSchema.safeParse({ name: formData.get("name"), email: formData.get("email"), password: formData.get("password"), planId: formData.get("planId") });
  if (!p.success) redirect(`/${lang}/admin/members?err=invalid`);
  if (await db.user.findUnique({ where: { email: p.data.email.toLowerCase() } })) redirect(`/${lang}/admin/members?err=exists`);
  const plan = await db.plan.findUnique({ where: { id: p.data.planId } });
  if (!plan) redirect(`/${lang}/admin/members?err=invalid`);
  const member = await db.user.create({
    data: { email: p.data.email.toLowerCase(), name: p.data.name, passwordHash: await bcrypt.hash(p.data.password, 10), role: "MEMBER", subscriptions: { create: { planId: plan.id, status: "ACTIVE" } } },
  });
  await log(user.email, "member.created", "User", member.id, plan.slug);
  revalidatePath(`/${lang}/admin`, "layout");
}

export async function setSubscriptionAction(lang: string, subscriptionId: string, status: "ACTIVE" | "PAUSED" | "CANCELLED") {
  const user = await requireUser(lang, ["OWNER"]);
  await db.subscription.update({ where: { id: subscriptionId }, data: { status } });
  await log(user.email, `subscription.${status.toLowerCase()}`, "Subscription", subscriptionId);
  revalidatePath(`/${lang}`, "layout");
}

const planSchema = z.object({ id: z.string(), priceEur: z.coerce.number().min(0).max(1000), perWeek: z.coerce.number().int().min(1).max(30).optional() });

export async function savePlanAction(lang: string, formData: FormData) {
  const user = await requireUser(lang, ["OWNER"]);
  const pw = String(formData.get("perWeek") ?? "").trim();
  const p = planSchema.safeParse({ id: formData.get("id"), priceEur: formData.get("price"), perWeek: pw === "" ? undefined : pw });
  if (!p.success) return;
  await db.plan.update({ where: { id: p.data.id }, data: { priceMonthlyCents: Math.round(p.data.priceEur * 100), classesPerWeek: p.data.perWeek ?? null, active: formData.get("active") === "on" } });
  await log(user.email, "plan.updated", "Plan", p.data.id);
  revalidatePath(`/${lang}`, "layout");
}

export async function handleEnquiryAction(lang: string, id: string) {
  const user = await requireUser(lang, ["OWNER"]);
  await db.enquiry.update({ where: { id }, data: { handled: true } });
  await log(user.email, "enquiry.handled", "Enquiry", id);
  revalidatePath(`/${lang}/admin`, "layout");
}

export async function generateAction(lang: string) {
  const user = await requireUser(lang, ["OWNER"]);
  const n = await generateSessions(14, user.email);
  revalidatePath(`/${lang}`, "layout");
  redirect(`/${lang}/admin/schedule?created=${n}`);
}

const rulesSchema = z.object({ bookAheadDays: z.coerce.number().int().min(1).max(60), bookCloseMin: z.coerce.number().int().min(0).max(240), cancelBeforeMin: z.coerce.number().int().min(0).max(1440) });

export async function saveRulesAction(lang: string, formData: FormData) {
  const user = await requireUser(lang, ["OWNER"]);
  const p = rulesSchema.safeParse({ bookAheadDays: formData.get("ahead"), bookCloseMin: formData.get("close"), cancelBeforeMin: formData.get("cancelBefore") });
  if (!p.success) return;
  await db.setting.upsert({ where: { id: 1 }, update: p.data, create: { id: 1, ...p.data } });
  await log(user.email, "rules.updated", "Setting", "1");
  revalidatePath(`/${lang}`, "layout");
}
