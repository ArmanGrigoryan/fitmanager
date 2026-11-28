import { redirect } from "next/navigation";
import { auth } from "@/auth";

export type Role = "OWNER" | "TRAINER" | "MEMBER";
export type StaffRole = "OWNER" | "TRAINER";

type SessionUser = { id: string; name: string; email: string; role: Role };

export async function currentUser(): Promise<SessionUser | null> {
  const session = await auth();
  const u = session?.user as { id?: string; name?: string | null; email?: string | null; role?: Role } | undefined;
  return u?.id ? ({ id: u.id, name: u.name ?? "", email: u.email ?? "", role: u.role ?? "MEMBER" } as SessionUser) : null;
}

/** Staff pages (owner and trainers). Members are sent to their account; `roles` narrows it further. Enforced on the server. */
export async function requireUser(lang: string, roles?: StaffRole[]) {
  const user = await currentUser();
  if (!user) redirect(`/${lang}/login`);
  if (user.role === "MEMBER") redirect(`/${lang}/account`);
  if (roles && !roles.includes(user.role as StaffRole)) redirect(`/${lang}/admin?forbidden=1`);
  return user as SessionUser & { role: StaffRole };
}

/** Member pages. Staff accounts are sent to the admin area. */
export async function requireMember(lang: string) {
  const user = await currentUser();
  if (!user) redirect(`/${lang}/login`);
  if (user.role !== "MEMBER") redirect(`/${lang}/admin`);
  return user;
}
