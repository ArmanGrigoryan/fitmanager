import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { savePlanAction } from "../actions";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { pick } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function PlansAdmin({ params }: PageProps<"/[lang]/admin/plans">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang, ["OWNER"]);
  const d = await getDictionary(lang);
  const t = d.admin.plans;
  const plans = await db.plan.findMany({ orderBy: { sortOrder: "asc" } });
  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title}</h1>
      <ul className="mt-6 grid gap-4">
        {plans.map((p) => (
          <li key={p.id} className="card">
            <form action={savePlanAction.bind(null, lang)} className="grid items-end gap-3 sm:grid-cols-[1fr_170px_220px_auto_auto]">
              <input type="hidden" name="id" value={p.id} />
              <p className="py-2 text-lg font-bold">{pick(p, "name", lang)}</p>
              <div><label className="label" htmlFor={`pr-${p.id}`}>{t.price}</label><input id={`pr-${p.id}`} name="price" type="number" min={0} step="0.01" defaultValue={(p.priceMonthlyCents / 100).toFixed(2)} className="field" /></div>
              <div><label className="label" htmlFor={`pw-${p.id}`}>{t.perWeek}</label><input id={`pw-${p.id}`} name="perWeek" type="number" min={1} max={30} defaultValue={p.classesPerWeek ?? ""} className="field" /></div>
              <label className="flex min-h-[44px] items-center gap-2"><input type="checkbox" name="active" defaultChecked={p.active} className="size-5" /> {t.active}</label>
              <button className="btn">{t.save}</button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
