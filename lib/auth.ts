import { createHmac, timingSafeEqual } from "node:crypto";
import { query } from "./db";

export type User = { id: string; name: string; email: string; role: "admin" | "patient" | "doctor"; doctor_id: string | null };

function sign(body: string) {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) throw new Error("SESSION_SECRET is missing or too short");
  return createHmac("sha256", secret).update(body).digest("base64url");
}
export function createToken(userId: string) {
  const body = `${userId}.${Date.now() + 7 * 24 * 3600 * 1000}`;
  return `${body}.${sign(body)}`;
}
/** The user always comes from the signed token, never from the request body or the AI. */
export async function currentUser(req: Request): Promise<User | null> {
  const token = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
  const [id, exp, sig] = token.split(".");
  if (!id || !exp || !sig) return null;
  const good = Buffer.from(sign(`${id}.${exp}`));
  const given = Buffer.from(sig);
  if (good.length !== given.length || !timingSafeEqual(good, given) || Number(exp) < Date.now()) return null;
  return (await query<User>("select id, name, email, role, doctor_id from users where id = $1", [id]))[0] ?? null;
}
export const fail = (status: number, error: string, extra: object = {}) => Response.json({ ok: false, error, ...extra }, { status });

/** Wraps a route: checks login and role, and turns crashes into a clear message. */
export function route<C = unknown>(roles: User["role"][], fn: (req: Request, user: User, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C) => {
    try {
      const user = await currentUser(req);
      if (!user) return fail(401, "Please log in again.");
      if (!roles.includes(user.role)) return fail(403, "You do not have access to this.");
      return await fn(req, user, ctx);
    } catch (e) {
      console.error(e);
      return fail(500, "Something went wrong on our side. Nothing was changed. Please try again.");
    }
  };
}
