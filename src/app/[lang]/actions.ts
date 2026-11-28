"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { GymError, bookClass, cancelBooking, createEnquiry } from "@/lib/gym";
import { requireMember } from "@/lib/session";

/** Member books a class. Business-rule errors go back to the timetable as ?err=CODE so the message is shown next to the class. */
export async function bookAction(lang: string, sessionId: string) {
  const user = await requireMember(lang);
  try {
    await bookClass(user.id, sessionId);
  } catch (e) {
    if (e instanceof GymError) redirect(`/${lang}/classes?err=${e.code}${e.detail ? `&n=${encodeURIComponent(e.detail)}` : ""}&at=${sessionId}`);
    throw e;
  }
  revalidatePath(`/${lang}`, "layout");
  redirect(`/${lang}/account?booked=1`);
}

export async function cancelBookingAction(lang: string, bookingId: string) {
  const user = await requireMember(lang);
  try {
    await cancelBooking(user.id, bookingId);
  } catch (e) {
    if (e instanceof GymError) redirect(`/${lang}/account?err=${e.code}`);
    throw e;
  }
  revalidatePath(`/${lang}`, "layout");
  redirect(`/${lang}/account?cancelled=1`);
}

export type EnquiryResult = { ok: true } | { ok: false; error: "name" | "email" | "generic" };

export async function submitEnquiry(input: { type: "TRIAL" | "MEMBERSHIP"; name: string; email: string; phone?: string; message?: string; planSlug?: string }): Promise<EnquiryResult> {
  try {
    await createEnquiry(input);
    return { ok: true };
  } catch (e) {
    if (e instanceof GymError && e.code === "INVALID") {
      if (String(input.name ?? "").trim().length < 2) return { ok: false, error: "name" };
      return { ok: false, error: "email" };
    }
    console.error("submitEnquiry failed", e);
    return { ok: false, error: "generic" };
  }
}
