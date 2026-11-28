import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { db } from "@/lib/db";
import { alternates, pick } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[lang]/trainers">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const d = await getDictionary(lang);
  return {
    title: d.meta.trainersTitle,
    description: d.meta.trainersDesc,
    alternates: alternates(lang, "/trainers"),
    openGraph: { title: d.meta.trainersTitle, description: d.meta.trainersDesc, url: `/${lang}/trainers`, locale: lang },
  };
}

export default async function Trainers({ params }: PageProps<"/[lang]/trainers">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const d = await getDictionary(lang);
  const trainers = await db.trainer.findMany({ where: { active: true }, orderBy: { name: "asc" }, include: { templates: { include: { classType: true } } } });
  return (
    <div className="mx-auto max-w-5xl px-4 py-12">
      <h1 className="text-4xl font-bold">{d.trainers.title}</h1>
      <ul className="mt-8 grid gap-6 md:grid-cols-3">
        {trainers.map((t) => {
          const types = [...new Map(t.templates.map((x) => [x.classTypeId, x.classType])).values()];
          return (
            <li key={t.id} className="card">
              <div aria-hidden="true" className="mb-4 grid aspect-square place-items-center rounded bg-charcoal font-display text-5xl text-[#ff7a3d]">{t.name.split(" ").map((p) => p[0]).join("")}</div>
              <h2 className="text-xl font-bold">{t.name}</h2>
              <p className="mt-1 text-muted">{pick(t, "bio", lang)}</p>
              <p className="mt-2 text-sm font-semibold">{d.trainers.classes}: {types.map((c) => pick(c, "name", lang)).join(", ")}</p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
