import { route } from "@/lib/auth";
import { transaction } from "@/lib/db";
import { resetDemoData } from "@/lib/seed.mjs";
export const POST = route(["admin"], async () => {
  await transaction((c) => resetDemoData(c));
  return Response.json({ ok: true, message: "Demo data has been reset." });
});
