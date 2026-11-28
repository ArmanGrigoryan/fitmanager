import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { generateAction, saveRulesAction } from "../actions";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/gym";
import { requireUser } from "@/lib/session";
import { pick } from "@/lib/site";

export const dynamic = "force-dynamic";

const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export default async function Schedule({ params, searchParams }: PageProps<"/[lang]/admin/schedule">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang, ["OWNER"]);
  const sp = await searchParams;
  const created = Array.isArray(sp.created) ? sp.created[0] : sp.created;
  const d = await getDictionary(lang);
  const t = d.admin.schedule;
  const [templates, settings] = await Promise.all([
    db.classTemplate.findMany({ where: { active: true }, include: { classType: true, trainer: true }, orderBy: [{ weekday: "asc" }, { startMin: "asc" }] }),
    getSettings(),
  ]);
  const order = [1, 2, 3, 4, 5, 6, 0];
  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title}</h1>

      <form action={generateAction.bind(null, lang)} className="card mt-6 flex flex-wrap items-center gap-4">
        <button className="btn">{t.generate}</button>
        {created != null && <p className="font-semibold text-ok" role="status" data-testid="generated">{t.created.replace("{n}", created)}</p>}
      </form>

      <h2 className="mt-8 text-2xl font-bold">{t.templates}</h2>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {order.map((wd) => {
          const list = templates.filter((x) => x.weekday === wd);
          return (
            <section key={wd} className="card" aria-label={d.days[wd]}>
              <h3 className="font-bold">{d.days[wd]}</h3>
              {list.length === 0 ? <p className="text-sm text-muted">–</p> : (
                <ul className="mt-1 grid gap-1 text-sm">
                  {list.map((x) => <li key={x.id}><span className="font-mono">{hm(x.startMin)}</span> {pick(x.classType, "name", lang)} · {x.trainer.name} · {t.capacity}: {x.capacity}</li>)}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      <h2 className="mt-8 text-2xl font-bold">{t.rules}</h2>
      <form action={saveRulesAction.bind(null, lang)} className="card mt-3 grid max-w-xl gap-4">
        <div><label className="label" htmlFor="ahead">{t.ahead}</label><input id="ahead" name="ahead" type="number" min={1} max={60} defaultValue={settings.bookAheadDays} className="field max-w-[160px]" /></div>
        <div><label className="label" htmlFor="close">{t.close}</label><input id="close" name="close" type="number" min={0} max={240} defaultValue={settings.bookCloseMin} className="field max-w-[160px]" /></div>
        <div><label className="label" htmlFor="cancelBefore">{t.cancelBefore}</label><input id="cancelBefore" name="cancelBefore" type="number" min={0} max={1440} defaultValue={settings.cancelBeforeMin} className="field max-w-[160px]" /></div>
        <button className="btn w-fit">{t.save}</button>
      </form>
    </div>
  );
}
