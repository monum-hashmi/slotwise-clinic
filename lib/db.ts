import pg from "pg";
import { pgConfig } from "./pg-config.mjs";

// Return "timestamp" columns as plain text. Turning them into JS Dates would apply the server's time zone.
pg.types.setTypeParser(1114, (v) => v.slice(0, 16)); // "2026-12-17 11:00"
pg.types.setTypeParser(1083, (v) => v.slice(0, 5)); // "10:00"

const g = globalThis as unknown as { pool?: pg.Pool };
export function pool() {
  return (g.pool ??= new pg.Pool({ ...pgConfig(process.env.DATABASE_URL), max: 4, connectionTimeoutMillis: 10000 }));
}
export async function query<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pool().query(sql, params)).rows as T[];
}
/** Everything inside succeeds together or nothing is saved. */
export async function transaction<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query("begin");
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
