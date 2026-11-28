"use client";

import { useState, useTransition } from "react";
import { submitEnquiry } from "../actions";

type Dict = { type: string; trial: string; membership: string; plan: string; anyPlan: string; name: string; email: string; phone: string; message: string; submit: string; done: string; privacy: string; errors: Record<string, string> };

export function JoinForm({ dict, plans, initialPlan, initialType }: { dict: Dict; plans: { slug: string; name: string }[]; initialPlan?: string; initialType: "TRIAL" | "MEMBERSHIP" }) {
  const [type, setType] = useState<"TRIAL" | "MEMBERSHIP">(initialType);
  const [f, setF] = useState({ name: "", email: "", phone: "", message: "", planSlug: initialPlan && plans.some((p) => p.slug === initialPlan) ? initialPlan : "" });
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (f.name.trim().length < 2) return setError("name");
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) return setError("email");
    start(async () => {
      const res = await submitEnquiry({ type, name: f.name, email: f.email, phone: f.phone || undefined, message: f.message || undefined, planSlug: type === "MEMBERSHIP" ? f.planSlug || undefined : undefined });
      if (res.ok) setDone(true);
      else setError(res.error);
    });
  }

  if (done) return <p className="card text-lg font-semibold text-ok" role="status" data-testid="enquiry-done">{dict.done}</p>;
  const radio = "flex cursor-pointer items-center gap-3 rounded border border-line bg-white p-3 has-[:checked]:border-charcoal has-[:checked]:ring-2 has-[:checked]:ring-brass";
  const fieldErr = (k: string) => error === k && <p className="err" role="alert">{dict.errors[k]}</p>;
  return (
    <form onSubmit={submit} noValidate className="grid gap-6">
      <fieldset className="card">
        <legend className="px-1 text-lg font-bold">{dict.type}</legend>
        <div className="mt-2 grid gap-2" role="radiogroup">
          {(["TRIAL", "MEMBERSHIP"] as const).map((t) => (
            <label key={t} className={radio}><input type="radio" name="type" className="size-5" checked={type === t} onChange={() => setType(t)} /><span className="font-semibold">{t === "TRIAL" ? dict.trial : dict.membership}</span></label>
          ))}
        </div>
        {type === "MEMBERSHIP" && (
          <div className="mt-4">
            <label className="label" htmlFor="plan">{dict.plan}</label>
            <select id="plan" className="field" value={f.planSlug} onChange={set("planSlug")}>
              <option value="">{dict.anyPlan}</option>
              {plans.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
            </select>
          </div>
        )}
      </fieldset>
      <fieldset className="card">
        <div className="grid gap-4">
          <div><label className="label" htmlFor="name">{dict.name}</label><input id="name" className="field" autoComplete="name" value={f.name} onChange={set("name")} />{fieldErr("name")}</div>
          <div><label className="label" htmlFor="email">{dict.email}</label><input id="email" type="email" className="field" autoComplete="email" value={f.email} onChange={set("email")} />{fieldErr("email")}</div>
          <div><label className="label" htmlFor="phone">{dict.phone}</label><input id="phone" type="tel" className="field" autoComplete="tel" value={f.phone} onChange={set("phone")} /></div>
          <div><label className="label" htmlFor="message">{dict.message}</label><textarea id="message" className="field" rows={3} maxLength={500} value={f.message} onChange={set("message")} /></div>
        </div>
        <p className="mt-3 text-sm text-muted">{dict.privacy}</p>
      </fieldset>
      {error === "generic" && <p className="err text-base" role="alert">{dict.errors.generic}</p>}
      <button type="submit" className="btn w-fit" disabled={pending}>{dict.submit}</button>
    </form>
  );
}
