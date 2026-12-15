import { fail, route } from "@/lib/auth";
import { propose } from "@/lib/booking";
// Creates a confirmation card. The patient comes from the login token, not from the body.
export const POST = route(["patient"], async (req, user) => {
  const b = await req.json().catch(() => null);
  if (!b || !["book", "reschedule", "cancel"].includes(b.type)) return fail(400, "Unknown request.");
  if (b.type === "book" && typeof b.doctorId !== "string") return fail(400, "Choose a doctor.");
  return Response.json(await propose(user.id, b));
});
