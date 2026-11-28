import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "./dictionaries";
import { alternates, siteUrl } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const d = await getDictionary(lang);
  return {
    title: d.meta.homeTitle,
    description: d.meta.homeDesc,
    alternates: alternates(lang),
    openGraph: { title: d.meta.homeTitle, description: d.meta.homeDesc, url: `/${lang}`, locale: lang },
    twitter: { title: d.meta.homeTitle, description: d.meta.homeDesc },
  };
}

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const d = await getDictionary(lang);

  // Structured data only states what the demo contains. No address, rating or phone is invented.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ExerciseGym",
    name: "FitManager Demo Gym",
    description: d.meta.homeDesc,
    url: `${siteUrl}/${lang}`,
    inLanguage: lang,
    openingHoursSpecification: [
      { "@type": "OpeningHoursSpecification", dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], opens: "06:30", closes: "22:00" },
      { "@type": "OpeningHoursSpecification", dayOfWeek: ["Saturday", "Sunday"], opens: "08:00", closes: "18:00" },
    ],
  };
  const features = [[d.home.f1, d.home.f1d], [d.home.f2, d.home.f2d], [d.home.f3, d.home.f3d]];

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <section className="bg-charcoal text-[#f6f3ee]">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-16 md:grid-cols-2 md:py-24">
          <div>
            <p className="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-[#ff7a3d]">{d.home.eyebrow}</p>
            <h1 className="text-4xl font-bold leading-tight md:text-6xl">{d.home.title}</h1>
            <p className="mt-5 max-w-lg text-lg text-[#d9d3c8]">{d.home.lead}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href={`/${lang}/join`} className="btn !bg-[#ff7a3d] !border-[#ff7a3d] !text-[#17181a]">{d.home.cta}</Link>
              <Link href={`/${lang}/classes`} className="btn btn-ghost !text-[#f6f3ee] !border-[#f6f3ee]">{d.home.seeClasses}</Link>
            </div>
          </div>
          <div aria-hidden="true" className="mx-auto w-full max-w-sm">
            <svg viewBox="0 0 320 220" className="h-auto w-full">
              <rect width="320" height="220" rx="10" fill="#26282b" />
              <rect x="30" y="92" width="18" height="36" rx="5" fill="#ff7a3d" />
              <rect x="52" y="76" width="18" height="68" rx="5" fill="#ff7a3d" />
              <rect x="70" y="106" width="180" height="8" fill="#f6f3ee" />
              <rect x="250" y="76" width="18" height="68" rx="5" fill="#ff7a3d" />
              <rect x="272" y="92" width="18" height="36" rx="5" fill="#ff7a3d" />
              <path d="M40 180h240" stroke="#ff7a3d" strokeWidth="6" strokeLinecap="round" opacity=".5" />
            </svg>
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-6xl gap-6 px-4 py-14 md:grid-cols-3" aria-label="Why FitManager">
        {features.map(([t, text]) => (
          <div key={t} className="card"><h2 className="text-xl font-bold">{t}</h2><p className="mt-2 text-muted">{text}</p></div>
        ))}
      </section>

      <section className="mx-auto grid max-w-6xl gap-6 px-4 md:grid-cols-3">
        <div className="card"><h2 className="text-xl font-bold">{d.home.facilitiesTitle}</h2><p className="mt-2 text-muted">{d.home.facilities}</p></div>
        <div className="card"><h2 className="text-xl font-bold">{d.home.hoursTitle}</h2><p className="mt-2">{d.home.hours}</p></div>
        <div className="card"><h2 className="text-xl font-bold">{d.home.locationTitle}</h2><p className="mt-2 text-muted">{d.home.location}</p></div>
      </section>
    </>
  );
}
