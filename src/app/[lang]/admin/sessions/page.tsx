import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { attendanceAction, cancelClassAction } from "../actions";
import { db } from "@/lib/db";
import { attendanceAllowed } from "@/lib/rules";
import { requireUser } from "@/lib/session";
import { pick } from "@/lib/site";

export const dynamic = "force-dynamic";

const hm = (d: Date) => d.toISOString().slice(11, 16);

/** Classes of one day with their bookings and attendance. Trainers only see their own classes. */
export default async function Sessions({ params, searchParams }: PageProps<"/[lang]/admin/sessions">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const user = await requireUser(lang);
  const sp = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const now = new Date();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(one(sp.date)) ? one(sp.date) : now.toISOString().slice(0, 10);
  const err = one(sp.err);
  const d = await getDictionary(lang);
  const t = d.admin.sessions;
  const mine = user.role === "TRAINER" ? await db.trainer.findUnique({ where: { userId: user.id } }) : null;
  const dayStart = new Date(`${date}T00:00:00.000Z`);
  const sessions = await db.classSession.findMany({
    where: { startsAt: { gte: dayStart, lt: new Date(dayStart.getTime() + 86_400_000) }, ...(mine ? { trainerId: mine.id } : {}) },
    include: { classType: true, trainer: true, bookings: { where: { status: { not: "CANCELLED" } }, include: { user: true }, orderBy: { createdAt: "asc" } } },
    orderBy: { startsAt: "asc" },
  });
  const errors = t.error as Record<string, string>;

  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title}</h1>
      <form className="mt-4 flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="date">{t.day}</label><input id="date" name="date" type="date" defaultValue={date} className="field" /></div>
        <button className="btn">{t.show}</button>
      </form>
      {err && <p className="err mt-3 text-base" role="alert">{errors[err] ?? err}</p>}

      {sessions.length === 0 ? <p className="mt-6 text-muted">{t.empty}</p> : (
        <ul className="mt-4 grid gap-4">
          {sessions.map((s) => {
            const started = attendanceAllowed(now, s.startsAt);
            return (
              <li key={s.id} className="card" data-testid="session-card">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-xl font-bold"><span className="font-mono">{hm(s.startsAt)}</span> {pick(s.classType, "name", lang)}{s.cancelled && <span className="ml-2 text-danger">({t.cancelled})</span>}</h2>
                  <p className="text-sm text-muted">{t.trainer}: {s.trainer.name} · {s.bookings.length}/{s.capacity}</p>
                </div>
                {s.bookings.length === 0 ? <p className="mt-2 text-sm text-muted">{t.nobody}</p> : (
                  <ul className="mt-2 grid gap-1">
                    {s.bookings.map((b) => (
                      <li key={b.id} className="flex flex-wrap items-center gap-3 text-sm" data-testid="booking-row">
                        <span className="min-w-40 font-semibold">{b.user.name}</span>
                        <span className="text-muted" data-testid="booking-status">{d.account.attendance[b.status]}</span>
                        {!s.cancelled && started && (
                          <span className="flex gap-1">
                            <form action={attendanceAction.bind(null, lang, b.id, "ATTENDED", date)}><button className="btn !min-h-[32px] !px-2 !text-xs">{t.attended}</button></form>
                            <form action={attendanceAction.bind(null, lang, b.id, "NO_SHOW", date)}><button className="btn btn-ghost !min-h-[32px] !px-2 !text-xs">{t.noShow}</button></form>
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                {!started && !s.cancelled && <p className="mt-2 text-xs text-muted">{t.notStarted}</p>}
                {user.role === "OWNER" && !s.cancelled && (
                  <form action={cancelClassAction.bind(null, lang, s.id)} className="mt-3"><button className="btn btn-danger !min-h-[32px] !px-2 !text-xs">{t.cancelClass}</button></form>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
