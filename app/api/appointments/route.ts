import { route } from "@/lib/auth";
import { getMyAppointments } from "@/lib/booking";
import { query } from "@/lib/db";
// Patient: only their own. Doctor: only their own schedule. Reception: everything, with history.
export const GET = route(["patient", "admin", "doctor"], async (_req, user) => {
  if (user.role === "patient") return Response.json({ ok: true, appointments: await getMyAppointments(user.id) });
  const appointments = await query(
    `select a.id, a.doctor_id, d.name doctor, u.name patient, a.start_at as start, a.status, a.reason,
       coalesce((select json_agg(json_build_object('action', l.action, 'oldStart', to_char(l.old_start,'YYYY-MM-DD HH24:MI'),
         'newStart', to_char(l.new_start,'YYYY-MM-DD HH24:MI'), 'by', b.role) order by l.id)
         from change_log l join users b on b.id=l.by_user where l.appointment_id=a.id), '[]') history
     from appointments a join doctors d on d.id=a.doctor_id join users u on u.id=a.patient_id
     where $1::text is null or a.doctor_id=$1 order by a.start_at, a.id`,
    [user.role === "doctor" ? user.doctor_id : null]);
  return Response.json({ ok: true, appointments });
});
