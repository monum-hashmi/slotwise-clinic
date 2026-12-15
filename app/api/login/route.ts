import { createToken, fail } from "@/lib/auth";
import { query } from "@/lib/db";
import { checkPassword } from "@/lib/password.mjs";
export async function POST(req: Request) {
  try {
    const { email, password } = await req.json().catch(() => ({}));
    if (typeof email !== "string" || typeof password !== "string") return fail(400, "Enter your email and password.");
    const u = (await query("select * from users where email=$1", [email.trim().toLowerCase()]))[0];
    if (!u || !checkPassword(password, u.password_hash)) return fail(401, "Wrong email or password.");
    return Response.json({ ok: true, token: createToken(u.id), user: { id: u.id, name: u.name, role: u.role } });
  } catch (e) {
    console.error(e);
    return fail(500, "Login is not available right now. Please try again.");
  }
}
