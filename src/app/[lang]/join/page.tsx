import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { JoinForm } from "./JoinForm";
import { db } from "@/lib/db";
import { alternates, pick } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[lang]/join">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const d = await getDictionary(lang);
  return {
    title: d.meta.joinTitle,
    description: d.meta.joinDesc,
    alternates: alternates(lang, "/join"),
    openGraph: { title: d.meta.joinTitle, description: d.meta.joinDesc, url: `/${lang}/join`, locale: lang },
  };
}

export default async function Join({ params, searchParams }: PageProps<"/[lang]/join">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const sp = await searchParams;
  const planParam = Array.isArray(sp.plan) ? sp.plan[0] : sp.plan;
  const d = await getDictionary(lang);
  const plans = await db.plan.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } });
  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <h1 className="mb-6 text-4xl font-bold">{d.join.title}</h1>
      <JoinForm dict={d.join} plans={plans.map((p) => ({ slug: p.slug, name: pick(p, "name", lang) }))} initialPlan={planParam} initialType={planParam ? "MEMBERSHIP" : "TRIAL"} />
    </div>
  );
}
