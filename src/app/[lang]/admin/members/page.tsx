import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { createMemberAction, setSubscriptionAction } from "../actions";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { pick } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function Members({ params, searchParams }: PageProps<"/[lang]/admin/members">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang, ["OWNER"]);
  const sp = await searchParams;
  const err = Array.isArray(sp.err) ? sp.err[0] : sp.err;
  const d = await getDictionary(lang);
  const t = d.admin.members;
  const [members, plans] = await Promise.all([
    db.user.findMany({ where: { role: "MEMBER" }, include: { subscriptions: { include: { plan: true }, orderBy: { startedAt: "desc" }, take: 1 }, _count: { select: { bookings: { where: { status: "BOOKED" } } } } }, orderBy: { createdAt: "desc" }, take: 200 }),
    db.plan.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }),
  ]);
  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title}</h1>
      <form action={createMemberAction.bind(null, lang)} className="card mt-6 grid gap-4">
        <h2 className="text-xl font-bold">{t.add}</h2>
        {err === "exists" && <p className="err" role="alert">{t.exists}</p>}
        {err === "invalid" && <p className="err" role="alert">{t.invalid}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="m-name">{t.name}</label><input id="m-name" name="name" required minLength={2} maxLength={80} className="field" /></div>
          <div><label className="label" htmlFor="m-email">{t.email}</label><input id="m-email" name="email" type="email" required className="field" /></div>
          <div><label className="label" htmlFor="m-pw">{t.password}</label><input id="m-pw" name="password" type="password" required minLength={8} autoComplete="new-password" className="field" /></div>
          <div>
            <label className="label" htmlFor="m-plan">{t.plan}</label>
            <select id="m-plan" name="planId" className="field" defaultValue={plans[1]?.id}>
              {plans.map((p) => <option key={p.id} value={p.id}>{pick(p, "name", lang)}</option>)}
            </select>
          </div>
        </div>
        <button className="btn w-fit">{t.create}</button>
      </form>

      {members.length === 0 ? <p className="mt-6 text-muted">{t.empty}</p> : (
        <ul className="mt-6 grid gap-3">
          {members.map((m) => {
            const sub = m.subscriptions[0];
            return (
              <li key={m.id} className="card flex flex-wrap items-center gap-x-6 gap-y-2" data-testid="member-row">
                <div className="min-w-48 flex-1"><p className="font-bold">{m.name}</p><p className="text-sm text-muted">{m.email}</p></div>
                <p className="text-sm">{sub ? `${pick(sub.plan, "name", lang)} · ${d.account.status[sub.status]}` : "–"} · {t.visits}: {m._count.bookings}</p>
                {sub && (
                  <div className="flex flex-wrap gap-1">
                    {sub.status === "ACTIVE" && <form action={setSubscriptionAction.bind(null, lang, sub.id, "PAUSED")}><button className="btn btn-ghost !min-h-[32px] !px-2 !text-xs">{t.pause}</button></form>}
                    {sub.status !== "ACTIVE" && sub.status !== "CANCELLED" && <form action={setSubscriptionAction.bind(null, lang, sub.id, "ACTIVE")}><button className="btn !min-h-[32px] !px-2 !text-xs">{t.resume}</button></form>}
                    {sub.status !== "CANCELLED" && <form action={setSubscriptionAction.bind(null, lang, sub.id, "CANCELLED")}><button className="btn btn-danger !min-h-[32px] !px-2 !text-xs">{t.cancelSub}</button></form>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
