import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { sessionsFromTemplates } from "../src/lib/rules";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL }) });

const plans = [
  { slug: "basic", sortOrder: 1, priceMonthlyCents: 2900, classesPerWeek: 2, nameEn: "Basic", nameNl: "Basis", nameFr: "Basique",
    descEn: "Gym floor access and up to 2 classes per week.", descNl: "Toegang tot de fitnessruimte en tot 2 lessen per week.", descFr: "Accès à la salle et jusqu'à 2 cours par semaine." },
  { slug: "standard", sortOrder: 2, priceMonthlyCents: 4500, classesPerWeek: 4, nameEn: "Standard", nameNl: "Standaard", nameFr: "Standard",
    descEn: "Gym floor access and up to 4 classes per week.", descNl: "Toegang tot de fitnessruimte en tot 4 lessen per week.", descFr: "Accès à la salle et jusqu'à 4 cours par semaine." },
  { slug: "premium", sortOrder: 3, priceMonthlyCents: 6500, classesPerWeek: null, nameEn: "Premium", nameNl: "Premium", nameFr: "Premium",
    descEn: "Gym floor access and unlimited classes.", descNl: "Toegang tot de fitnessruimte en onbeperkt lessen.", descFr: "Accès à la salle et cours illimités." },
];
const classTypes = [
  { slug: "hiit", durationMin: 45, level: "all", nameEn: "HIIT", nameNl: "HIIT", nameFr: "HIIT", descEn: "High-intensity intervals for strength and stamina.", descNl: "Intensieve intervallen voor kracht en conditie.", descFr: "Intervalles intenses pour la force et l'endurance." },
  { slug: "yoga", durationMin: 60, level: "beginner", nameEn: "Yoga flow", nameNl: "Yogaflow", nameFr: "Yoga flow", descEn: "A calm flowing class for mobility and focus.", descNl: "Een rustige, vloeiende les voor souplesse en focus.", descFr: "Un cours fluide et calme pour la mobilité et la concentration." },
  { slug: "spin", durationMin: 45, level: "all", nameEn: "Spin", nameNl: "Spinning", nameFr: "Spinning", descEn: "Indoor cycling to music.", descNl: "Indoor cycling op muziek.", descFr: "Cyclisme en salle en musique." },
  { slug: "strength", durationMin: 60, level: "advanced", nameEn: "Strength lab", nameNl: "Krachtlab", nameFr: "Atelier force", descEn: "Barbell and dumbbell strength work.", descNl: "Krachttraining met barbell en dumbbells.", descFr: "Travail de force avec barres et haltères." },
  { slug: "pilates", durationMin: 55, level: "beginner", nameEn: "Pilates", nameNl: "Pilates", nameFr: "Pilates", descEn: "Core strength and posture.", descNl: "Core stability en houding.", descFr: "Renforcement du centre et posture." },
];
const trainers = [
  { slug: "nora", name: "Nora Vermeulen", bioEn: "Former sprinter; leads HIIT and strength (demo profile).", bioNl: "Voormalig sprinter; geeft HIIT en kracht (demoprofiel).", bioFr: "Ancienne sprinteuse ; anime HIIT et force (profil de démonstration)." },
  { slug: "marc", name: "Marc Dubois", bioEn: "Cycling coach with a love of playlists (demo profile).", bioNl: "Fietscoach met een passie voor playlists (demoprofiel).", bioFr: "Coach cyclisme passionné de playlists (profil de démonstration)." },
  { slug: "aya", name: "Aya Hassan", bioEn: "Yoga and pilates teacher (demo profile).", bioNl: "Yoga- en pilateslerares (demoprofiel).", bioFr: "Professeure de yoga et de pilates (profil de démonstration)." },
];
// [classType, trainer, weekday (0=Sun), start HH:MM, capacity]
const timetable: [string, string, number, string, number][] = [
  ["hiit", "nora", 1, "18:00", 12], ["spin", "marc", 1, "19:00", 14], ["yoga", "aya", 2, "07:30", 10], ["strength", "nora", 2, "18:30", 8],
  ["pilates", "aya", 3, "12:15", 10], ["spin", "marc", 3, "18:00", 14], ["hiit", "nora", 4, "07:00", 12], ["yoga", "aya", 4, "19:30", 10],
  ["strength", "nora", 5, "17:30", 8], ["spin", "marc", 5, "18:30", 14], ["hiit", "nora", 6, "09:30", 12], ["yoga", "aya", 6, "11:00", 10], ["pilates", "aya", 0, "10:00", 10],
];
const mins = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

async function main() {
  await db.activityLog.deleteMany();
  await db.enquiry.deleteMany();
  await db.booking.deleteMany();
  await db.classSession.deleteMany();
  await db.classTemplate.deleteMany();
  await db.classType.deleteMany();
  await db.trainer.deleteMany();
  await db.subscription.deleteMany();
  await db.plan.deleteMany();
  await db.setting.deleteMany();
  await db.user.deleteMany();

  const hash = await bcrypt.hash("demo1234", 10);
  await db.user.create({ data: { email: "owner@fitmanager.demo", name: "Demo Owner", passwordHash: hash, role: "OWNER" } });
  const noraUser = await db.user.create({ data: { email: "trainer@fitmanager.demo", name: "Nora Vermeulen", passwordHash: hash, role: "TRAINER" } });
  await db.setting.create({ data: { id: 1 } });

  const pl: Awaited<ReturnType<typeof db.plan.create>>[] = [];
  for (const p of plans) pl.push(await db.plan.create({ data: p }));
  const ct: Record<string, Awaited<ReturnType<typeof db.classType.create>>> = {};
  for (const c of classTypes) ct[c.slug] = await db.classType.create({ data: c });
  const tr: Record<string, Awaited<ReturnType<typeof db.trainer.create>>> = {};
  for (const t of trainers) tr[t.slug] = await db.trainer.create({ data: { ...t, userId: t.slug === "nora" ? noraUser.id : null } });
  const templates: Awaited<ReturnType<typeof db.classTemplate.create>>[] = [];
  for (const [c, t, wd, time, cap] of timetable) templates.push(await db.classTemplate.create({ data: { classTypeId: ct[c].id, trainerId: tr[t].id, weekday: wd, startMin: mins(time), capacity: cap } }));

  // Sessions for the last 14 and next 21 days.
  const today = new Date(); today.setUTCHours(0, 0, 0, 0);
  const from = new Date(today.getTime() - 14 * 86_400_000).toISOString().slice(0, 10);
  const planned = sessionsFromTemplates(templates.map((t) => ({ id: t.id, weekday: t.weekday, startMin: t.startMin, durationMin: classTypes.find((c) => ct[c.slug].id === t.classTypeId)!.durationMin })), from, 35);
  const byId = new Map(templates.map((t) => [t.id, t]));
  await db.classSession.createMany({ data: planned.map((p) => { const t = byId.get(p.templateId)!; return { classTypeId: t.classTypeId, trainerId: t.trainerId, startsAt: p.startsAt, endsAt: p.endsAt, capacity: t.capacity }; }), skipDuplicates: true });
  const sessions = await db.classSession.findMany({ orderBy: { startsAt: "asc" } });

  // Members with demo subscriptions; the first one is the demo member login.
  const names = ["Demo Member", "Lotte Janssens", "Karim Benali", "Eva Smet", "Tom De Wit", "Sara Lambert", "Jens Peeters", "Mila Claes"];
  const members: Awaited<ReturnType<typeof db.user.create>>[] = [];
  for (const [i, n] of names.entries()) {
    const u = await db.user.create({ data: { email: i === 0 ? "member@fitmanager.demo" : `member${i}@fitmanager.demo`, name: n, passwordHash: hash, role: "MEMBER" } });
    members.push(u);
    await db.subscription.create({ data: { userId: u.id, planId: pl[i === 0 ? 1 : i % 3].id, status: i === 7 ? "PAUSED" : "ACTIVE", startedAt: new Date(today.getTime() - (30 + i * 10) * 86_400_000) } });
  }

  // Past attendance (for trends and occupancy) and a few upcoming bookings.
  const now = new Date();
  let k = 0;
  for (const s of sessions) {
    const past = s.endsAt < now;
    const n = Math.min(s.capacity, 3 + (k % 5));
    for (let j = 0; j < n; j++) {
      const m = members[1 + ((k + j) % 6)]; // other active members (0 = demo member, 7 = paused)
      await db.booking.upsert({
        where: { sessionId_userId: { sessionId: s.id, userId: m.id } }, update: {},
        create: { sessionId: s.id, userId: m.id, status: past ? ((k + j) % 6 === 0 ? "NO_SHOW" : "ATTENDED") : "BOOKED" },
      });
    }
    k++;
  }
  // The demo member keeps a light history: two attended past classes and one upcoming booking.
  const pastOnes = sessions.filter((s) => s.endsAt < now).slice(-3);
  for (const s of pastOnes.slice(0, 2)) await db.booking.upsert({ where: { sessionId_userId: { sessionId: s.id, userId: members[0].id } }, update: {}, create: { sessionId: s.id, userId: members[0].id, status: "ATTENDED" } });
  const nextOne = sessions.find((s) => s.startsAt > new Date(now.getTime() + 3 * 86_400_000));
  if (nextOne) await db.booking.upsert({ where: { sessionId_userId: { sessionId: nextOne.id, userId: members[0].id } }, update: {}, create: { sessionId: nextOne.id, userId: members[0].id, status: "BOOKED" } });
  console.log(`Seeded: ${pl.length} plans, ${classTypes.length} class types, ${trainers.length} trainers, ${templates.length} weekly templates, ${sessions.length} sessions, ${members.length} members. Logins: owner@/trainer@/member@fitmanager.demo, password demo1234`);
}

main().finally(() => db.$disconnect());
