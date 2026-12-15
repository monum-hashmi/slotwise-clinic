import { route } from "@/lib/auth";
import { clinicToday, longDate } from "@/lib/clock";
export const GET = route(["patient", "admin", "doctor"], async (_req, user) =>
  Response.json({ ok: true, user: { id: user.id, name: user.name, role: user.role }, clinicToday: clinicToday(), clinicDateLabel: longDate(clinicToday()) }));
