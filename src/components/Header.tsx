import Link from "next/link";
import type { Dictionary } from "@/app/[lang]/dictionaries";
import type { Lang } from "@/lib/site";
import { currentUser } from "@/lib/session";
import { LangSwitcher } from "./LangSwitcher";

export async function Header({ lang, dict }: { lang: Lang; dict: Dictionary }) {
  const user = await currentUser();
  const links = [
    { href: `/${lang}`, label: dict.nav.home },
    { href: `/${lang}/plans`, label: dict.nav.plans },
    { href: `/${lang}/classes`, label: dict.nav.classes },
    { href: `/${lang}/trainers`, label: dict.nav.trainers },
  ];
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <Link href={`/${lang}`} className="font-display text-2xl font-bold tracking-tight">
          Fit<span className="text-brass">Manager</span>
        </Link>
        <nav aria-label="Main" className="flex flex-wrap items-center gap-x-5 gap-y-1">
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="py-2 hover:underline">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <LangSwitcher lang={lang} label={dict.nav.language} />
          {user ? (
            <Link href={user.role === "MEMBER" ? `/${lang}/account` : `/${lang}/admin`} className="btn btn-ghost">
              {user.role === "MEMBER" ? dict.nav.account : dict.nav.admin}
            </Link>
          ) : (
            <Link href={`/${lang}/login`} className="btn btn-ghost">
              {dict.nav.login}
            </Link>
          )}
          <Link href={`/${lang}/join`} className="btn">
            {dict.nav.join}
          </Link>
        </div>
      </div>
    </header>
  );
}
