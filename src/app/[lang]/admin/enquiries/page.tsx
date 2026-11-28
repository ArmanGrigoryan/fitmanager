import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { handleEnquiryAction } from "../actions";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Enquiries({ params }: PageProps<"/[lang]/admin/enquiries">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang, ["OWNER"]);
  const d = await getDictionary(lang);
  const t = d.admin.enquiries;
  const rows = await db.enquiry.findMany({ orderBy: [{ handled: "asc" }, { createdAt: "desc" }], take: 100 });
  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title}</h1>
      {rows.length === 0 ? <p className="mt-6 text-muted">{t.empty}</p> : (
        <ul className="mt-4 grid gap-3">
          {rows.map((e) => (
            <li key={e.id} className="card" data-testid="enquiry-row">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-bold">{e.name} <span className="ml-2 rounded bg-charcoal px-2 py-0.5 text-xs font-semibold text-white">{e.type === "TRIAL" ? t.trial : t.membership}</span></p>
                <time className="font-mono text-sm text-muted" dateTime={e.createdAt.toISOString()}>{e.createdAt.toISOString().slice(0, 16).replace("T", " ")}</time>
              </div>
              <p className="text-sm text-muted">{e.email}{e.phone ? ` · ${e.phone}` : ""}{e.planSlug ? ` · ${e.planSlug}` : ""}</p>
              {e.message && <p className="mt-1">{e.message}</p>}
              {e.handled ? <p className="mt-2 text-sm font-semibold text-ok">{t.handled} ✓</p> : <form action={handleEnquiryAction.bind(null, lang, e.id)} className="mt-2"><button className="btn btn-ghost !min-h-[36px] !px-3">{t.markHandled}</button></form>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
