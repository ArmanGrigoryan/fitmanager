import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { bookAction } from "../actions";
import { db } from "@/lib/db";
import { activePlan, getSettings } from "@/lib/gym";
import { bookingWindow, spotsLeft } from "@/lib/rules";
import { currentUser } from "@/lib/session";
import { alternates, pick } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[lang]/classes">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const d = await getDictionary(lang);
  return {
    title: d.meta.classesTitle,
    description: d.meta.classesDesc,
    alternates: alternates(lang, "/classes"),
    openGraph: { title: d.meta.classesTitle, description: d.meta.classesDesc, url: `/${lang}/classes`, locale: lang },
  };
}

const hm = (d: Date) => d.toISOString().slice(11, 16);
const addDays = (d: string, n: number) => new Date(new Date(`${d}T00:00:00.000Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);

export default async function Classes({ params, searchParams }: PageProps<"/[lang]/classes">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const d = await getDictionary(lang);
  const t = d.classes;
  const user = await currentUser();
  const isMember = user?.role === "MEMBER";
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  const settings = await getSettings();
  const plan = isMember ? await activePlan(user.id) : null;

  const sessions = await db.classSession.findMany({
    where: { startsAt: { gte: new Date(`${today}T00:00:00.000Z`), lt: new Date(`${addDays(today, 7)}T00:00:00.000Z`) } },
    include: { classType: true, trainer: true, _count: { select: { bookings: { where: { status: { in: ["BOOKED", "ATTENDED", "NO_SHOW"] } } } } } },
    orderBy: { startsAt: "asc" },
  });
  const mine = isMember ? await db.booking.findMany({ where: { userId: user.id, status: { in: ["BOOKED", "ATTENDED", "NO_SHOW"] }, sessionId: { in: sessions.map((s) => s.id) } }, select: { sessionId: true } }) : [];
  const mineIds = new Set(mine.map((m) => m.sessionId));
  const err = one(sp.err);
  const errAt = one(sp.at);
  const errors = t.error as Record<string, string>;

  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": sessions.filter((s) => !s.cancelled).slice(0, 30).map((s) => ({
      "@type": "Event", name: pick(s.classType, "name", lang), startDate: s.startsAt.toISOString(), endDate: s.endsAt.toISOString(),
      organizer: { "@type": "Organization", name: "FitManager Demo Gym" }, performer: { "@type": "Person", name: s.trainer.name },
    })),
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <h1 className="text-4xl font-bold">{t.title}</h1>
      {isMember && !plan && <p className="err mt-3 text-base" role="status">{t.nosub}</p>}
      {days.map((day) => {
        const list = sessions.filter((s) => s.startsAt.toISOString().slice(0, 10) === day);
        return (
          <section key={day} className="mt-8" aria-labelledby={`d-${day}`}>
            <h2 id={`d-${day}`} className="border-b-2 border-charcoal pb-1 text-xl font-bold">{d.days[new Date(`${day}T00:00:00.000Z`).getUTCDay()]} <span className="font-mono text-base font-normal text-muted">{day}</span></h2>
            {list.length === 0 ? <p className="mt-2 text-muted">{t.empty}</p> : (
              <ul className="mt-3 grid gap-3">
                {list.map((s) => {
                  const left = spotsLeft(s.capacity, s._count.bookings);
                  const win = bookingWindow(now, s.startsAt, settings);
                  const booked = mineIds.has(s.id);
                  return (
                    <li key={s.id} className="card flex flex-wrap items-center gap-x-6 gap-y-2" data-testid="class-card">
                      <p className="w-24 font-mono text-lg font-bold">{hm(s.startsAt)}</p>
                      <div className="flex-1">
                        <h3 className="text-lg font-bold">{pick(s.classType, "name", lang)} <span className="ml-1 text-sm font-normal text-muted">({t.level[s.classType.level as "beginner" | "all" | "advanced"]}, {s.classType.durationMin} {t.min})</span></h3>
                        <p className="text-sm text-muted">{t.with} {s.trainer.name}</p>
                        <p className={`text-sm font-semibold ${s.cancelled ? "text-danger" : left === 0 ? "text-danger" : "text-ok"}`}>{s.cancelled ? t.cancelled : left === 0 ? t.full : t.spots.replace("{n}", String(left))}</p>
                        {err && errAt === s.id && <p className="err" role="alert">{(errors[err] ?? errors.generic).replace("{n}", one(sp.n))}</p>}
                      </div>
                      {!s.cancelled && (
                        isMember ? (
                          booked ? <span className="font-semibold text-ok">{t.booked} ✓</span>
                          : left > 0 && win === "OK" ? <form action={bookAction.bind(null, lang, s.id)}><button className="btn !min-h-[40px]">{t.book}</button></form>
                          : null
                        ) : !user ? <Link href={`/${lang}/login`} className="btn btn-ghost !min-h-[40px]">{t.login}</Link> : null
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
