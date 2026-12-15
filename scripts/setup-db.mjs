// Creates the tables, doctors, logins and seed appointments. Safe to run again.
import { readFileSync } from "node:fs";
import pg from "pg";
import { DOCTORS, USERS, emailFor, resetDemoData } from "../lib/seed.mjs";
import { hashPassword } from "../lib/password.mjs";
import { pgConfig } from "../lib/pg-config.mjs";

const client = new pg.Client(pgConfig(process.env.DATABASE_URL));
await client.connect();
try {
  await client.query("begin");
  await client.query(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
  for (const d of DOCTORS)
    await client.query(
      `insert into doctors values ($1,$2,$3,$4,$5,$6) on conflict (id) do update
       set name=excluded.name, speciality=excluded.speciality, days=excluded.days, opens=excluded.opens, closes=excluded.closes`, d);
  for (const [id, name, role, doctorId] of USERS)
    await client.query(
      `insert into users (id,email,password_hash,name,role,doctor_id) values ($1,$2,$3,$4,$5,$6)
       on conflict (id) do update set email=excluded.email, password_hash=excluded.password_hash,
       name=excluded.name, role=excluded.role, doctor_id=excluded.doctor_id`,
      [id, emailFor(id), hashPassword("Demo123!"), name, role, doctorId]);
  await resetDemoData(client);
  await client.query("commit");
  console.log("Database ready: 3 doctors, 8 logins, 3 appointments.");
} catch (e) {
  await client.query("rollback");
  throw e;
} finally {
  await client.end();
}
