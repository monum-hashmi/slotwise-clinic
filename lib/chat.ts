// The conversation: understand -> check the real schedule -> show a card -> wait for yes.
import { understand, type Understood } from "./ai";
import {
  confirmProposal, declineProposal, getAvailableSlots, getDoctor, getMyAppointments, listDoctors, nearestFree, pendingProposal, propose,
  type Doctor, type Problem, type Proposal, type Request_, type Slot,
} from "./booking";
import { clinicNow, longDate, longDateTime, weekdayName } from "./clock";
import { query } from "./db";
import { emergencyKind, looksUrdu, yesOrNo } from "./phrases";

/** What we were in the middle of, so "11:30 is fine" and the slot buttons know what they refer to. */
type Open = { intent: "book" | "reschedule" | "cancel"; doctor: string | null; appointment_id: number | null; date: string | null; time: string | null; reason: string | null };
export type Reply = { text: string; proposal?: Proposal; slots?: Slot[]; open?: Open; tone?: "success" | "error" | "emergency" };
export type Status = (text: string) => void;
type Lang = "en" | "ur";

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Database checks take milliseconds, so keep the loading message up long enough to read. */
async function show<T>(status: Status, text: string, work: Promise<T>): Promise<T> {
  status(text);
  return (await Promise.all([work, pause(400)]))[0];
}
const say = (lang: Lang, en: string, ur: string) => (lang === "ur" ? ur : en);
const shortName = (d: Doctor) => d.name.split(" ").slice(0, 2).join(" ");

export const saveMessage = (userId: string, role: "user" | "assistant", content: string, meta: object | null = null) =>
  query("insert into messages (user_id, role, content, meta) values ($1,$2,$3,$4)", [userId, role, content, meta && JSON.stringify(meta)]);
export const loadMessages = (userId: string) =>
  query<{ id: number; role: "user" | "assistant"; content: string; meta: Omit<Reply, "text"> | null }>(
    "select * from (select id, role, content, meta from messages where user_id=$1 order by id desc limit 60) m order by id", [userId]);

const EMERGENCY_TEXT = "This could be an emergency, so I have not booked anything. Please call 1122 now, or go to the nearest emergency department straight away. If someone is near you, ask them to help.";
const EMERGENCY_UR = "Yeh emergency ho sakti hai, is liye maine koi booking nahi ki. Abhi 1122 par call karein, ya foran qareebi hospital ki emergency mein jayein. Koi paas ho to us se madad lein.";
const SELF_HARM_UR = "Mujhe bohat afsos hai ke aap aisa mehsoos kar rahe hain. Aap ko abhi madad milni chahiye, sirf booking kaafi nahi. Abhi 1122 par call karein ya qareebi emergency mein jayein, aur kisi bharosemand shakhs ko apne paas rehne ko kahein.";
const SELF_HARM_TEXT = "I'm really sorry you are feeling this way. You deserve help right now, and a booking is not enough. Please call 1122 or go to the nearest emergency department now, and ask someone you trust to stay with you.";

function problemText(p: Problem, lang: Lang, d: Doctor, date: string, time: string | null) {
  let text = p.message;
  if (lang === "ur") {
    const at = time ? longDateTime(`${date} ${time}`) : longDate(date);
    const days = d.days.map(weekdayName).join(", ");
    text = ({
      SLOT_TAKEN: `${at} par ${d.name} ka slot pehle se book hai.`,
      CLOSED: `${longDate(date)} ko clinic band hai. Clinic Monday se Friday khula hota hai.`,
      NOT_WORKING: `${d.name} is din nahi baithte. Un ke din: ${days}.`,
      OUTSIDE_HOURS: `${d.name} ka time ${d.opens} se ${d.closes} tak hai, aur aakhri appointment closing se 30 minute pehle hoti hai.`,
      FULL: `${longDate(date)} ko ${d.name} ka koi slot khali nahi.`,
    } as Record<string, string>)[p.code] ?? p.message;
  }
  return p.alternatives.length ? `${text} ${say(lang, "These are the nearest free times:", "Yeh qareebi khali times hain:")}` : text;
}

/** Used by the Confirm/Cancel buttons and by a typed yes or no, so both behave the same. */
export async function answerCard(userId: string, id: string, yes: boolean, lang: Lang = "en"): Promise<Reply & { ok: boolean; code?: string }> {
  const p = (await query("select * from proposals where id=$1 and patient_id=$2", [id, userId]))[0];
  const r = yes ? await confirmProposal(userId, id) : await declineProposal(userId, id);
  const doctor = p && (await getDoctor(p.doctor_id));
  let out: Reply;
  if (r.ok) {
    const text = !yes ? say(lang, r.message, "Theek hai, kuch change nahi kiya.")
      : say(lang, r.message, `Ho gaya. ${doctor!.name}, ${longDateTime(p.new_start ?? p.old_start)}${p.type === "cancel" ? " wali appointment cancel ho gayi" : ""}.`);
    out = { text, tone: yes ? "success" : undefined };
  } else if (r.alternatives.length && doctor) {
    const start: string = p.new_start;
    out = { text: problemText(r, lang, doctor, start.slice(0, 10), start.slice(11)), slots: r.alternatives, tone: "error",
      open: { intent: p.type, doctor: p.doctor_id, appointment_id: p.appointment_id, date: start.slice(0, 10), time: start.slice(11), reason: p.reason } };
  } else out = { text: r.message, tone: "error" };
  const { text, ...meta } = out;
  await saveMessage(userId, "assistant", text, meta);
  return { ok: r.ok, code: r.ok ? undefined : r.code, ...out };
}

/** Checks one exact slot and returns either a confirmation card or the nearest free slots. */
async function offer(userId: string, r: Request_, d: Doctor, lang: Lang, status: Status): Promise<Reply> {
  const open: Open = { intent: r.type, doctor: d.id, appointment_id: r.type === "book" ? null : r.appointmentId,
    date: r.type === "cancel" ? null : r.date, time: r.type === "cancel" ? null : r.time, reason: r.type === "book" ? r.reason ?? null : null };
  const label = r.type === "cancel" ? `Finding your appointment with ${shortName(d)}...` : `Checking ${shortName(d)}'s availability on ${longDate(r.date)} at ${r.time}...`;
  const res = await show(status, label, propose(userId, r));
  if (!res.ok) return { text: problemText(res, lang, d, open.date ?? "", open.time), slots: res.alternatives, open };
  const p = res.proposal;
  const text = p.type === "cancel" ? say(lang, p.summary, `Kya main ${p.doctor} ke saath ${longDateTime(p.oldStart!)} wali appointment cancel kar doon?`)
    : p.type === "book" ? say(lang, `${longDateTime(p.newStart!)} is free. ${p.summary}`, `${longDateTime(p.newStart!)} khali hai. Kya main ${p.doctor} ke saath book kar doon?`)
    : say(lang, `${longDateTime(p.newStart!)} is free. ${p.summary}`, `${longDateTime(p.newStart!)} khali hai. Kya main ${p.doctor} ki appointment ${longDateTime(p.oldStart!)} se wahan move kar doon?`);
  return { text, proposal: p, open };
}

export async function handleMessage(userId: string, message: string, pick: string | null, status: Status): Promise<Reply> {
  const before = await loadMessages(userId);
  const last = before.at(-1)?.role === "assistant" ? before.at(-1)! : null;
  await saveMessage(userId, "user", message);
  const guess: Lang = looksUrdu(message) ? "ur" : "en";

  // 1. Emergencies come first and never reach the AI or the booking code.
  const danger = emergencyKind(message);
  const pending = await pendingProposal(userId);
  if (danger) {
    if (pending) await declineProposal(userId, pending.id);
    return { tone: "emergency", text: danger === "self_harm" ? say(guess, SELF_HARM_TEXT, SELF_HARM_UR) : say(guess, EMERGENCY_TEXT, EMERGENCY_UR) };
  }

  // 2. A typed yes or no. "Yes" only counts for the card that is the latest thing on screen.
  const cardOnScreen = pending && last?.meta?.proposal?.id === pending.id;
  const yn = yesOrNo(message, cardOnScreen ? pending.type : undefined);
  if (yn === "yes" && cardOnScreen) {
    status("Saving your change...");
    return { ...(await answerCard(userId, pending.id, true, guess)), saved: true } as Reply;
  }
  if (yn === "no") {
    if (pending) return { ...(await answerCard(userId, pending.id, false, guess)), saved: true } as Reply;
    return { text: say(guess, "Okay, nothing was changed.", "Theek hai, kuch change nahi kiya.") };
  }
  if (yn === "yes") {
    if (pending) return { text: say(guess, `Just to be sure: ${pending.summary}`, `Confirm karne ke liye: ${pending.summary}`), proposal: pending };
    if (last?.meta?.slots?.length) return { text: say(guess, "Which time would you like?", "Kaunsa time theek hai?"), slots: last.meta.slots, open: last.meta.open };
    return { text: say(guess, "There is nothing waiting for your confirmation. What would you like to do?", "Abhi confirm karne ke liye kuch nahi hai. Kya karna chahenge?") };
  }

  const open = last?.meta?.open ?? null;
  const [doctors, all] = await Promise.all([listDoctors(), getMyAppointments(userId)]);
  const mine = all.filter((a) => a.status === "BOOKED" && a.start > clinicNow());

  // 3. A tapped slot button already says exactly what is wanted, so no AI is needed.
  if (pick && open && open.intent !== "cancel") {
    const d = doctors.find((x) => x.id === open.doctor);
    const date = pick.slice(0, 10), time = pick.slice(11);
    const lang: Lang = looksUrdu(last!.content) ? "ur" : "en";
    if (d && open.intent === "book") return offer(userId, { type: "book", doctorId: d.id, date, time, reason: open.reason ?? undefined }, d, lang, status);
    if (d && open.appointment_id) return offer(userId, { type: "reschedule", appointmentId: open.appointment_id, date, time }, d, lang, status);
  }

  // 4. Everything else goes to the AI, which only returns a structured request.
  status("Understanding your request...");
  let u: Understood;
  try {
    u = await understand(message, { doctors, appointments: mine, open, history: before.map(({ role, content }) => ({ role, content })) },
      () => status("This is taking a little longer, trying again..."));
  } catch {
    return { tone: "error", open: open ?? undefined,
      text: say(guess, "Sorry, the assistant is not available right now. Nothing was changed. Please try again in a moment.", "Maazrat, assistant abhi available nahi hai. Kuch change nahi hua. Thori dair baad dobara try karein.") };
  }
  return act(userId, u, doctors, mine, pending, status);
}

async function act(userId: string, u: Understood, doctors: Doctor[], mine: Awaited<ReturnType<typeof getMyAppointments>>, pending: Proposal | null, status: Status): Promise<Reply> {
  const lang = u.language;
  const t = (en: string, ur: string) => say(lang, en, ur);
  const doctorList = doctors.map((d) => `• ${d.name}, ${d.speciality}: ${d.days.map((n) => weekdayName(n).slice(0, 3)).join(", ")}, ${d.opens} to ${d.closes}`).join("\n");
  const myList = mine.map((a) => `• ${a.doctor}, ${longDateTime(a.start)}`).join("\n");
  const wanted = u.date && u.date !== u.busy_date ? u.date : null;
  const openWith = (intent: "book" | "reschedule", doctor: string | null, appointment_id: number | null = null): Open =>
    ({ intent, doctor, appointment_id, date: wanted, time: u.time, reason: u.reason });

  switch (u.intent) {
    case "emergency":
      if (pending) await declineProposal(userId, pending.id);
      return { tone: "emergency", text: t(EMERGENCY_TEXT, EMERGENCY_UR) };
    case "privacy":
      return { text: t("I can't share other patients' information or act on their appointments. I can only show yours.", "Main doosre patients ki maloomat nahi dikha sakta. Sirf aap ki apni appointments dikha sakta hoon.")
        + (myList ? `\n${myList}` : t(" You have no upcoming appointments.", " Aap ki koi appointment nahi hai.")) };
    case "medical_advice":
      return { text: t("I can't give a diagnosis or suggest medicines, but a doctor can help. Would you like to book a visit? Tell me which doctor and day.", "Main bimari ya dawai ke baare mein nahi bata sakta, lekin doctor madad kar sakte hain. Kis doctor ke saath aur kis din book karoon?") + `\n${doctorList}` };
    case "my_appointments":
      return { text: myList ? `${t("Your upcoming appointments:", "Aap ki appointments:")}\n${myList}` : t("You have no upcoming appointments. Would you like to book one?", "Aap ki koi appointment nahi hai. Kya book karni hai?") };
    case "doctors":
      return { text: `${t("Our doctors (closed Saturday and Sunday):", "Hamare doctors (Saturday aur Sunday band):")}\n${doctorList}` };
    case "greeting":
    case "other":
      // An unclear answer while a card is waiting: ask again instead of guessing.
      if (pending) return { text: t(`Please confirm or cancel this first. ${pending.summary}`, `Pehle is ka jawab dein, haan ya nahi: ${pending.summary}`), proposal: pending };
      return { text: t("I can book, move or cancel your clinic appointments. For example: \"Book the dentist on Friday at 4\".", "Main aap ki appointment book, move ya cancel kar sakta hoon. Misal: \"Friday 4 baje dentist book kar do\".") };
    case "availability":
    case "book": {
      const d = doctors.find((x) => x.id === u.doctor);
      if (!d) return { text: `${t("Which doctor would you like to see?", "Kis doctor se milna hai?")}\n${doctorList}`, open: openWith("book", null) };
      if (u.intent === "book" && wanted && u.time) return offer(userId, { type: "book", doctorId: d.id, date: wanted, time: u.time, reason: u.reason ?? undefined }, d, lang, status);
      return freeSlots(d, wanted, u, openWith("book", d.id), lang, status);
    }
    case "reschedule":
    case "cancel": {
      const options = u.appointment_id ? mine.filter((a) => a.id === u.appointment_id) : mine.filter((a) => !u.doctor || a.doctor_id === u.doctor);
      if (!options.length) return { text: mine.length ? `${t("I could not find that appointment. You have:", "Woh appointment nahi mili. Aap ki appointments:")}\n${myList}`
        : t("You have no upcoming appointments to change. Would you like to book one?", "Aap ki koi appointment nahi hai. Kya book karni hai?") };
      if (options.length > 1) return { text: `${t("Which appointment do you mean?", "Kaunsi appointment?")}\n${options.map((a) => `• ${a.doctor}, ${longDateTime(a.start)}`).join("\n")}`,
        open: { intent: u.intent, doctor: null, appointment_id: null, date: wanted, time: u.time, reason: null } };
      const a = options[0], d = doctors.find((x) => x.id === a.doctor_id)!;
      if (u.intent === "cancel") return offer(userId, { type: "cancel", appointmentId: a.id }, d, lang, status);
      if (!wanted && !u.time) return freeSlots(d, null, u, openWith("reschedule", d.id, a.id), lang, status, a.start.slice(11));
      // "Friday" alone keeps the same time; "make it 12" alone keeps the same day. The card shows both in full.
      return offer(userId, { type: "reschedule", appointmentId: a.id, date: wanted ?? a.start.slice(0, 10), time: u.time ?? a.start.slice(11) }, d, lang, status);
    }
  }
}

async function freeSlots(d: Doctor, date: string | null, u: Understood, open: Open, lang: Lang, status: Status, near?: string): Promise<Reply> {
  if (!date) {
    const slots = await show(status, `Finding ${shortName(d)}'s next free times...`, nearestFree(d, clinicNow().slice(0, 10), u.time ?? near ?? d.opens, 4, u.busy_date ?? ""));
    return { text: say(lang, `${d.name}'s next free times are below. Which one suits you?`, `${d.name} ke agle khali times yeh hain. Kaunsa theek hai?`), slots, open };
  }
  const r = await show(status, `Checking ${shortName(d)}'s free times on ${longDate(date)}...`, getAvailableSlots(d, date));
  if (!r.ok) return { text: problemText(r, lang, d, date, null), slots: r.alternatives, open };
  const asked = u.time && r.slots.some((s) => s.start.endsWith(u.time!));
  const lead = u.time ? say(lang, asked ? `Yes, ${u.time} is free. ` : `${u.time} is not free. `, asked ? `Ji, ${u.time} khali hai. ` : `${u.time} khali nahi hai. `) : "";
  return { text: lead + say(lang, `${d.name} is free on ${longDate(date)} at these times. Which one suits you?`, `${longDate(date)} ko ${d.name} in times par khali hain. Kaunsa theek hai?`), slots: r.slots, open };
}
