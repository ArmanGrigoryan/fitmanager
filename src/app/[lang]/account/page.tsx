import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { cancelBookingAction } from "../actions";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/gym";
import { canCancel, weekStart } from "@/lib/rules";
import { requireMember } from "@/lib/session";
import { formatPrice, pick } from "@/lib/site";
import { signOut } from "@/auth";

export const dynamic = "force-dynamic";

// Private page: never indexed.
export const metadata: Metadata = { robots: { index: false, follow: false } };

const hm = (d: Date) => d.toISOString().slice(11, 16);

export default async function Account({ params, searchParams }: PageProps<"/[lang]/account">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const user = await requireMember(lang);
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const d = await getDictionary(lang);
  const t = d.account;
  const now = new Date();
  const settings = await getSettings();
  const [sub, bookings] = await Promise.all([
    db.subscription.findFirst({ where: { userId: user.id }, include: { plan: true }, orderBy: { startedAt: "desc" } }),
    db.booking.findMany({ where: { userId: user.id, status: { not: "CANCELLED" } }, include: { session: { include: { classType: true, trainer: true } } }, orderBy: { session: { startsAt: "asc" } } }),
  ]);
  const upcoming = bookings.filter((b) => b.session.endsAt > now);
  const past = bookings.filter((b) => b.session.endsAt <= now).slice(-5).reverse();
  const wk = weekStart(now);
  const usedThisWeek = bookings.filter((b) => weekStart(b.session.startsAt) === wk).length;
  const limit = sub?.status === "ACTIVE" ? sub.plan.classesPerWeek : null;
  const errors = t.error as Record<string, string>;
  async function out() {
    "use server";
    await signOut({ redirectTo: `/${lang}/login` });
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-4xl font-bold">{t.title}</h1>
      <p className="mt-2 text-lg">{t.hello.replace("{name}", user.name.split(" ")[0])}</p>
      {one(sp.booked) && <p className="mt-3 font-semibold text-ok" role="status" data-testid="booked-ok">{d.classes.booked} ✓</p>}
      {one(sp.cancelled) && <p className="mt-3 font-semibold text-ok" role="status" data-testid="cancelled-ok">{t.attendance.CANCELLED} ✓</p>}
      {one(sp.err) && <p className="err mt-3 text-base" role="alert">{errors[one(sp.err)] ?? d.errors.error}</p>}

      <section className="card mt-6" aria-labelledby="m-h">
        <h2 id="m-h" className="text-xl font-bold">{t.membership}</h2>
        {sub ? (
          <p className="mt-2">{t.plan}: <strong>{pick(sub.plan, "name", lang)}</strong> · {formatPrice(sub.plan.priceMonthlyCents, lang)} {d.plans.perMonth} · <span className="font-semibold">{t.status[sub.status]}</span>
            {limit != null && <span className="block text-sm text-muted">{t.left.replace("{n}", String(Math.max(0, limit - usedThisWeek)))}</span>}</p>
        ) : <p className="mt-2 text-muted">{t.none}</p>}
      </section>

      <h2 className="mt-8 text-2xl font-bold">{t.upcoming}</h2>
      {upcoming.length === 0 ? <p className="mt-2 text-muted">{t.noUpcoming}</p> : (
        <ul className="mt-3 grid gap-3">
          {upcoming.map((b) => (
            <li key={b.id} className="card flex flex-wrap items-center gap-x-6 gap-y-2" data-testid="my-booking">
              <p className="font-mono">{b.session.startsAt.toISOString().slice(0, 10)} {hm(b.session.startsAt)}</p>
              <p className="flex-1 font-bold">{pick(b.session.classType, "name", lang)} <span className="text-sm font-normal text-muted">{d.classes.with} {b.session.trainer.name}</span></p>
              {b.status === "BOOKED" && (canCancel(now, b.session.startsAt, settings.cancelBeforeMin)
                ? <form action={cancelBookingAction.bind(null, lang, b.id)}><button className="btn btn-ghost !min-h-[36px] !px-3">{t.cancel}</button></form>
                : <span className="text-sm text-muted">{t.tooLate}</span>)}
            </li>
          ))}
        </ul>
      )}
      <Link href={`/${lang}/classes`} className="btn mt-4">{t.book}</Link>

      {past.length > 0 && (
        <>
          <h2 className="mt-8 text-2xl font-bold">{t.past}</h2>
          <ul className="mt-3 grid gap-2">
            {past.map((b) => (
              <li key={b.id} className="card flex flex-wrap justify-between gap-2 py-3 text-sm">
                <span className="font-mono">{b.session.startsAt.toISOString().slice(0, 10)}</span>
                <span>{pick(b.session.classType, "name", lang)}</span>
                <span className="font-semibold">{t.attendance[b.status]}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <form action={out} className="mt-8"><button className="btn btn-ghost">{d.admin.nav.signOut}</button></form>
    </div>
  );
}
