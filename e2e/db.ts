import { randomUUID } from "node:crypto";
import pg from "pg";

// Direct SQL access for e2e set-up and clean-up only (e.g. creating a class that has already started, which the UI cannot do).
const pool = new pg.Pool({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL, max: 2 });

export async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  const r = await pool.query(sql, params);
  return r.rows as T[];
}
// Timestamps are stored as UTC wall-clock in "timestamp without time zone" columns: send them without an offset.
const utc = (d: Date) => d.toISOString().replace("Z", "");
export const id = () => randomUUID().replace(/-/g, "");
export const closeDb = () => pool.end();

export async function createSession(opts: { type: string; trainer: string; startsAt: Date; durationMin: number; capacity: number }): Promise<string> {
  const [ct] = await q<{ id: string }>('SELECT id FROM "ClassType" WHERE slug = $1', [opts.type]);
  const [tr] = await q<{ id: string }>('SELECT id FROM "Trainer" WHERE slug = $1', [opts.trainer]);
  const sid = id();
  await q('INSERT INTO "ClassSession"(id, "classTypeId", "trainerId", "startsAt", "endsAt", capacity, cancelled) VALUES ($1,$2,$3,$4,$5,$6,false)', [sid, ct.id, tr.id, utc(opts.startsAt), utc(new Date(opts.startsAt.getTime() + opts.durationMin * 60_000)), opts.capacity]);
  return sid;
}
export async function bookDirect(sessionId: string, email: string) {
  const [u] = await q<{ id: string; name: string }>('SELECT id, name FROM "User" WHERE email = $1', [email]);
  await q('INSERT INTO "Booking"(id, "sessionId", "userId", status) VALUES ($1,$2,$3,\'BOOKED\') ON CONFLICT ("sessionId","userId") DO UPDATE SET status = \'BOOKED\'', [id(), sessionId, u.id]);
  return u;
}
export async function deleteSession(sessionId: string) {
  await q('DELETE FROM "Booking" WHERE "sessionId" = $1', [sessionId]);
  await q('DELETE FROM "ClassSession" WHERE id = $1', [sessionId]);
}
