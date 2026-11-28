import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { db } from "@/lib/db";
import { alternates, formatPrice, pick, siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[lang]/plans">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const d = await getDictionary(lang);
  return {
    title: d.meta.plansTitle,
    description: d.meta.plansDesc,
    alternates: alternates(lang, "/plans"),
    openGraph: { title: d.meta.plansTitle, description: d.meta.plansDesc, url: `/${lang}/plans`, locale: lang },
  };
}

export default async function Plans({ params }: PageProps<"/[lang]/plans">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const d = await getDictionary(lang);
  const plans = await db.plan.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } });
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: plans.map((p, i) => ({
      "@type": "ListItem", position: i + 1,
      item: { "@type": "Offer", name: pick(p, "name", lang), description: pick(p, "desc", lang), price: (p.priceMonthlyCents / 100).toFixed(2), priceCurrency: "EUR", url: `${siteUrl}/${lang}/join?plan=${p.slug}` },
    })),
  };
  return (
    <div className="mx-auto max-w-5xl px-4 py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <h1 className="text-4xl font-bold">{d.plans.title}</h1>
      <p className="mt-2 text-sm text-muted">{d.plans.demoNote}</p>
      <ul className="mt-8 grid gap-4 md:grid-cols-3">
        {plans.map((p) => (
          <li key={p.id} className="card flex flex-col">
            <h2 className="text-2xl font-bold">{pick(p, "name", lang)}</h2>
            <p className="mt-2 text-3xl font-bold">{formatPrice(p.priceMonthlyCents, lang)} <span className="text-sm font-normal text-muted">{d.plans.perMonth}</span></p>
            <p className="mt-2 flex-1 text-muted">{pick(p, "desc", lang)}</p>
            <p className="mt-2 font-semibold">{p.classesPerWeek == null ? d.plans.unlimited : d.plans.perWeek.replace("{n}", String(p.classesPerWeek))}</p>
            <Link href={`/${lang}/join?plan=${p.slug}`} className="btn mt-4">{d.plans.join}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
