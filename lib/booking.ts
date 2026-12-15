// All booking rules live here. The AI never decides any of this.
import type { PoolClient } from "pg";
import { query, transaction } from "./db";
import { addDays, clinicNow, clinicToday, isDate, isTime, longDate, longDateTime, toMinutes, toTime, weekday, weekdayName } from "./clock";

export type Doctor = { id: string; name: string; speciality: string; days: number[]; opens: string; closes: string };
export type Slot = { start: string; label: string };
export type Proposal = {
  id: string; type: "book" | "reschedule" | "cancel"; doctor: string;
  oldStart: string | null; newStart: string | null; summary: string;
};
export type Problem = { ok: false; code: string; message: string; alternatives: Slot[] };
export type Request_ =
  | { type: "book"; doctorId: string; date: string; time: string; reason?: string }
  | { type: "reschedule"; appointmentId: number; date: string; time: string }
  | { type: "cancel"; appointmentId: number };

const SLOT = 30;
const problem = (code: string, message: string, alternatives: Slot[] = []): Problem => ({ ok: false, code, message, alternatives });

export const listDoctors = () => query<Doctor>("select * from doctors order by name");
export const getDoctor = async (id: string) => (await query<Doctor>("select * from doctors where id = $1", [id]))[0] ?? null;

function daySlots(d: Doctor) {
  const out: string[] = [];
  for (let m = toMinutes(d.opens); m + SLOT <= toMinutes(d.closes); m += SLOT) out.push(toTime(m));
  return out;
}
const workingDays = (d: Doctor) => d.days.map(weekdayName).join(", ").replace(/, ([^,]*)$/, " and $1");

/** Why a doctor cannot be seen on a date, or null if the day is fine. */
function dayProblem(d: Doctor, date: string): [string, string] | null {
  if (date < clinicToday()) return ["PAST", `${longDate(date)} has already passed.`];
  if (weekday(date) >= 6) return ["CLOSED", `The clinic is closed on ${longDate(date)}. We are open Monday to Friday.`];
  if (!d.days.includes(weekday(date)))
    return ["NOT_WORKING", `${d.name} does not work on ${weekdayName(weekday(date))}s. Working days: ${workingDays(d)}.`];
  return null;
}

async function freeTimes(d: Doctor, from: string, to: string) {
  const taken = new Set(
    (await query<{ start_at: string }>(
      "select start_at from appointments where doctor_id=$1 and status='BOOKED' and start_at >= $2 and start_at < $3",
      [d.id, from, addDays(to, 1)])).map((r) => r.start_at));
  return (date: string) =>
    dayProblem(d, date) ? [] : daySlots(d).filter((t) => `${date} ${t}` > clinicNow() && !taken.has(`${date} ${t}`));
}

export async function getAvailableSlots(d: Doctor, date: string) {
  const bad = dayProblem(d, date);
  if (bad) return problem(bad[0], bad[1], await nearestFree(d, date));
  const free = (await freeTimes(d, date, date))(date);
  if (!free.length) return problem("FULL", `${d.name} has no free slots on ${longDate(date)}.`, await nearestFree(d, date));
  return { ok: true as const, slots: free.map((t) => ({ start: `${date} ${t}`, label: longDateTime(`${date} ${t}`) })) };
}

/** Closest free slots: at most two on the nearest day, then the next working days. */
export async function nearestFree(d: Doctor, date: string, time = d.opens, count = 3, skipDate = ""): Promise<Slot[]> {
  const first = date < clinicToday() ? clinicToday() : date;
  const free = await freeTimes(d, first, addDays(first, 30));
  const out: string[] = [];
  for (let i = 0; i <= 30 && out.length < count; i++) {
    const day = addDays(first, i);
    if (day === skipDate) continue;
    const near = free(day).sort((a, b) => Math.abs(toMinutes(a) - toMinutes(time)) - Math.abs(toMinutes(b) - toMinutes(time)));
    out.push(...near.slice(0, Math.min(out.length ? 1 : 2, count - out.length)).map((t) => `${day} ${t}`));
  }
  return out.map((start) => ({ start, label: longDateTime(start) }));
}

/** Every rule for one slot. Runs when we propose and again when the patient confirms. */
async function checkSlot(d: Doctor, start: string): Promise<Problem | null> {
  const date = start.slice(0, 10), time = start.slice(11);
  const stop = async (code: string, message: string) => problem(code, message, await nearestFree(d, date, time));
  const bad = dayProblem(d, date);
  if (bad) return stop(...bad);
  if (!daySlots(d).includes(time)) {
    const last = daySlots(d).at(-1)!;
    return toMinutes(time) < toMinutes(d.opens) || toMinutes(time) > toMinutes(last)
      ? stop("OUTSIDE_HOURS", `${d.name} works ${d.opens} to ${d.closes}. The last appointment starts at ${last}.`)
      : stop("BAD_SLOT", `Appointments start every ${SLOT} minutes, on the hour or half hour.`);
  }
  if (start <= clinicNow()) return stop("PAST", `${longDateTime(start)} has already passed.`);
  const taken = await query("select 1 from appointments where doctor_id=$1 and start_at=$2 and status='BOOKED'", [d.id, start]);
  return taken.length ? stop("SLOT_TAKEN", `${longDateTime(start)} with ${d.name} is already booked.`) : null;
}

export async function getMyAppointments(patientId: string) {
  return query<{ id: number; doctor_id: string; doctor: string; speciality: string; start: string; status: string; reason: string | null }>(
    `select a.id, a.doctor_id, d.name doctor, d.speciality, a.start_at as start, a.status, a.reason
     from appointments a join doctors d on d.id = a.doctor_id where a.patient_id = $1 order by a.status, a.start_at`, [patientId]);
}

function describe(p: { type: string; doctor: string; oldStart: string | null; newStart: string | null }) {
  if (p.type === "book") return `Book ${p.doctor} on ${longDateTime(p.newStart!)}?`;
  if (p.type === "cancel") return `Cancel your appointment with ${p.doctor} on ${longDateTime(p.oldStart!)}?`;
  return `Move your appointment with ${p.doctor} from ${longDateTime(p.oldStart!)} to ${longDateTime(p.newStart!)}?`;
}

/** Saves a pending request and returns the confirmation card. It does NOT touch any appointment. */
export async function propose(patientId: string, r: Request_): Promise<{ ok: true; proposal: Proposal } | Problem> {
  let doctorId: string, appointmentId: number | null = null, oldStart: string | null = null;
  if (r.type === "book") doctorId = r.doctorId;
  else {
    const a = Number.isInteger(r.appointmentId)
      ? (await query("select * from appointments where id=$1 and patient_id=$2 and status='BOOKED'", [r.appointmentId, patientId]))[0]
      : null;
    if (!a) return problem("NOT_FOUND", "I could not find that appointment in your bookings.");
    if (a.start_at <= clinicNow()) return problem("PAST", "That appointment has already passed.");
    doctorId = a.doctor_id; appointmentId = a.id; oldStart = a.start_at;
  }
  const doctor = await getDoctor(doctorId);
  if (!doctor) return problem("NO_DOCTOR", "I could not find that doctor.");

  let newStart: string | null = null;
  if (r.type !== "cancel") {
    if (!isDate(r.date) || !isTime(r.time)) return problem("BAD_DATE", "Please give a valid date and time.");
    newStart = `${r.date} ${r.time}`;
    if (newStart === oldStart) return problem("SAME_SLOT", `Your appointment is already on ${longDateTime(newStart)}.`);
    const bad = await checkSlot(doctor, newStart);
    if (bad) return bad;
  }
  const reason = r.type === "book" ? r.reason?.slice(0, 200) || null : null;
  const id = await transaction(async (c) => {
    await replacePending(c, patientId);
    return (await c.query(
      `insert into proposals (patient_id,type,doctor_id,appointment_id,old_start,new_start,reason)
       values ($1,$2,$3,$4,$5,$6,$7) returning id`, [patientId, r.type, doctorId, appointmentId, oldStart, newStart, reason])).rows[0].id;
  });
  const p = { id, type: r.type, doctor: doctor.name, oldStart, newStart };
  return { ok: true, proposal: { ...p, summary: describe(p) } };
}
const replacePending = (c: PoolClient, patientId: string) =>
  c.query("update proposals set status='REPLACED' where patient_id=$1 and status='PENDING'", [patientId]);

/** The card currently waiting for this patient's yes or no. Use it when they type "yes". */
export async function pendingProposal(patientId: string): Promise<Proposal | null> {
  const p = (await query(
    `select p.id, p.type, d.name doctor, p.old_start as "oldStart", p.new_start as "newStart"
     from proposals p join doctors d on d.id=p.doctor_id
     where p.patient_id=$1 and p.status='PENDING' order by p.created_at desc limit 1`, [patientId]))[0];
  return p ? { ...p, summary: describe(p) } : null;
}

/** "No": closes the card and changes nothing else. */
export async function declineProposal(patientId: string, id: string) {
  const rows = await query("update proposals set status='CANCELLED' where id=$1 and patient_id=$2 and status='PENDING' returning id", [id, patientId]);
  return rows.length ? { ok: true as const, message: "Okay, nothing was changed." } : problem("NOT_PENDING", "That request is no longer open. Nothing was changed.");
}

/** The only function that changes appointments. The button and a typed "yes" both call it. */
export async function confirmProposal(patientId: string, id: string): Promise<{ ok: true; message: string } | Problem> {
  const p = (await query("select * from proposals where id=$1 and patient_id=$2", [id, patientId]))[0];
  if (!p) return problem("NOT_FOUND", "That request was not found. Nothing was changed.");
  const doctor = (await getDoctor(p.doctor_id))!;
  const done =
    p.type === "book" ? `Booked: ${doctor.name} on ${longDateTime(p.new_start)}.`
    : p.type === "cancel" ? `Cancelled: ${doctor.name} on ${longDateTime(p.old_start)}.`
    : `Moved: your appointment with ${doctor.name} is now on ${longDateTime(p.new_start)}.`;
  if (p.status === "CONFIRMED") return { ok: true, message: done }; // a double click is harmless
  if (p.status !== "PENDING") return problem("NOT_PENDING", "That request is no longer open. Nothing was changed.");

  if (p.new_start) {
    const bad = await checkSlot(doctor, p.new_start);
    if (bad) {
      await query("update proposals set status='FAILED' where id=$1 and status='PENDING'", [id]);
      return bad;
    }
  }
  try {
    return await transaction(async (c) => {
      const lock = (await c.query("select status from proposals where id=$1 for update", [id])).rows[0];
      if (lock?.status === "CONFIRMED") return { ok: true as const, message: done };
      if (lock?.status !== "PENDING") return problem("NOT_PENDING", "That request is no longer open. Nothing was changed.");

      let apptId = p.appointment_id;
      if (p.type === "book") {
        apptId = (await c.query(
          "insert into appointments (doctor_id,patient_id,start_at,reason) values ($1,$2,$3,$4) returning id",
          [p.doctor_id, patientId, p.new_start, p.reason])).rows[0].id;
      } else {
        // Same row is updated, so the old slot is freed and the new one taken in one step.
        const changed = p.type === "cancel"
          ? await c.query("update appointments set status='CANCELLED' where id=$1 and patient_id=$2 and status='BOOKED' and start_at=$3", [apptId, patientId, p.old_start])
          : await c.query("update appointments set start_at=$4 where id=$1 and patient_id=$2 and status='BOOKED' and start_at=$3", [apptId, patientId, p.old_start, p.new_start]);
        if (!changed.rowCount) {
          await c.query("update proposals set status='FAILED' where id=$1", [id]);
          return problem("CHANGED", "That appointment has changed since you asked. Nothing was changed.");
        }
      }
      const action = { book: "BOOKED", cancel: "CANCELLED", reschedule: "RESCHEDULED" }[p.type as Proposal["type"]];
      await c.query("insert into change_log (appointment_id,action,old_start,new_start,by_user) values ($1,$2,$3,$4,$5)",
        [apptId, action, p.old_start, p.new_start, patientId]);
      await c.query("update proposals set status='CONFIRMED' where id=$1", [id]);
      return { ok: true as const, message: done };
    });
  } catch (e: any) {
    // 23505 = the unique index fired: someone else took the slot a moment earlier.
    if (e?.code !== "23505") throw e;
    await query("update proposals set status='FAILED' where id=$1", [id]);
    return problem("SLOT_TAKEN", `${longDateTime(p.new_start)} with ${doctor.name} was just booked by someone else. Nothing was changed.`,
      await nearestFree(doctor, p.new_start.slice(0, 10), p.new_start.slice(11)));
  }
}
