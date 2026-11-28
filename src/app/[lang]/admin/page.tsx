import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { db } from "@/lib/db";
import { occupancyPct } from "@/lib/rules";
import { requireUser } from "@/lib/session";
import { formatPrice, pick } from "@/lib/site";

export const dynamic = "force-dynamic";

const hm = (d: Date) => d.toISOString().slice(11, 16);

export default async function Dashboard({ params, searchParams }: PageProps<"/[lang]/admin">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const sp = await searchParams;
  const user = await requireUser(lang);
  const d = await getDictionary(lang);
  const t = d.admin.dashboard;
  const now = new Date();
  const dayStart = new Date(now.toISOString().slice(0, 10) + "T00:00:00.000Z");
  const week = new Date(dayStart.getTime() + 7 * 86_400_000);
  const trendFrom = new Date(dayStart.getTime() - 13 * 86_400_000);
  const used = { in: ["BOOKED", "ATTENDED", "NO_SHOW"] as ("BOOKED" | "ATTENDED" | "NO_SHOW")[] };

  const myTrainer = user.role === "TRAINER" ? await db.trainer.findUnique({ where: { userId: user.id } }) : null;
  const [activeSubs, upcoming, past, mine] = await Promise.all([
    db.subscription.findMany({ where: { status: "ACTIVE" }, include: { plan: true } }),
    db.classSession.findMany({ where: { startsAt: { gte: now, lt: week }, cancelled: false, ...(myTrainer ? { trainerId: myTrainer.id } : {}) }, include: { _count: { select: { bookings: { where: { status: used } } } } } }),
    db.booking.findMany({ where: { session: { startsAt: { gte: trendFrom, lt: now }, ...(myTrainer ? { trainerId: myTrainer.id } : {}) }, status: { in: ["ATTENDED", "NO_SHOW"] } }, select: { status: true, session: { select: { startsAt: true } } } }),
    myTrainer ? db.classSession.findMany({ where: { trainerId: myTrainer.id, startsAt: { gte: dayStart, lt: new Date(dayStart.getTime() + 86_400_000) }, cancelled: false }, include: { classType: true, _count: { select: { bookings: { where: { status: used } } } } }, orderBy: { startsAt: "asc" } }) : Promise.resolve([]),
  ]);
  const cap = upcoming.reduce((s, x) => s + x.capacity, 0);
  const booked = upcoming.reduce((s, x) => s + x._count.bookings, 0);
  const revenue = activeSubs.reduce((s, x) => s + x.plan.priceMonthlyCents, 0);
  const perDay = new Map<string, { a: number; n: number }>();
  for (const b of past) {
    const k = b.session.startsAt.toISOString().slice(0, 10);
    const cur = perDay.get(k) ?? { a: 0, n: 0 };
    if (b.status === "ATTENDED") cur.a++; else cur.n++;
    perDay.set(k, cur);
  }
  const days = [...perDay.keys()].sort();
  const max = Math.max(1, ...[...perDay.values()].map((v) => v.a + v.n));

  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title}</h1>
      {sp.forbidden && <p className="err mt-2" role="alert">{d.admin.forbidden}</p>}
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <div className="card"><p className="text-sm text-muted">{t.members}</p><p className="text-3xl font-bold" data-testid="active-members">{new Set(activeSubs.map((s) => s.userId)).size}</p></div>
        <div className="card"><p className="text-sm text-muted">{t.occupancy}</p><p className="text-3xl font-bold">{occupancyPct(cap, booked)}%</p></div>
        {user.role === "OWNER" && <div className="card"><p className="text-sm text-muted">{t.revenue}</p><p className="text-3xl font-bold">{formatPrice(revenue, lang)}</p></div>}
      </div>

      {myTrainer && (
        <>
          <h2 className="mt-8 text-xl font-bold">{t.myClasses}</h2>
          {mine.length === 0 ? <p className="mt-2 text-muted">{t.none}</p> : (
            <ul className="mt-2 grid gap-2">
              {mine.map((s) => <li key={s.id} className="card flex justify-between py-3"><span className="font-mono">{hm(s.startsAt)}</span><span>{pick(s.classType, "name", lang)}</span><strong>{s._count.bookings}/{s.capacity}</strong></li>)}
            </ul>
          )}
        </>
      )}

      <h2 className="mt-8 text-xl font-bold">{t.trend}</h2>
      {days.length === 0 ? <p className="mt-2 text-muted">{t.none}</p> : (
        <ul className="mt-3 grid gap-1" aria-label={t.trend}>
          {days.map((day) => {
            const v = perDay.get(day)!;
            return (
              <li key={day} className="flex items-center gap-3 text-sm">
                <span className="w-24 font-mono">{day.slice(5)}</span>
                <span aria-hidden="true" className="flex h-4 flex-1 overflow-hidden rounded bg-line"><span className="bg-ok" style={{ width: `${(v.a / max) * 100}%` }} /><span className="bg-danger" style={{ width: `${(v.n / max) * 100}%` }} /></span>
                <span>{v.a} {t.attended} · {v.n} {t.noShow}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
