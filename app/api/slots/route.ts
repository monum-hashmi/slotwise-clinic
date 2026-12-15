import { fail, route } from "@/lib/auth";
import { getAvailableSlots, getDoctor } from "@/lib/booking";
import { isDate } from "@/lib/clock";
// GET /api/slots?doctor=nadia&date=2026-12-18
export const GET = route(["patient", "admin"], async (req) => {
  const q = new URL(req.url).searchParams;
  const doctor = await getDoctor(q.get("doctor") || "");
  const date = q.get("date");
  if (!doctor || !isDate(date)) return fail(400, "Choose a doctor and a valid date.");
  return Response.json(await getAvailableSlots(doctor, date));
});
