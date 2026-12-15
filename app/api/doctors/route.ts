import { route } from "@/lib/auth";
import { listDoctors } from "@/lib/booking";
export const GET = route(["patient", "admin", "doctor"], async () => Response.json({ ok: true, doctors: await listDoctors() }));
