// Compares every configured AI model on the same sentences. Uses no database, so it is quick and resets nothing.
// npm run test:models                          -> the models the app uses
// npm run test:models -- vendor/model ...      -> also try other OpenRouter models, open source ones included
import { registerHooks } from "node:module";
registerHooks({ resolve: (s, c, next) => next(s.startsWith("./") && !/\.\w+$/.test(s) ? `${s}.ts` : s, c) });
const { ask, providers } = await import("../lib/ai.ts");

const doctors = [["nadia", "Dr. Nadia Rehman", "General Physician"], ["kashif", "Dr. Kashif Mir", "Dentist"], ["amna", "Dr. Amna Farooq", "Paediatrician (children)"]].map(([id, name, speciality]) => ({ id, name, speciality }));
const MINE = [{ id: 1, doctor_id: "nadia", start: "2026-12-17 11:00" }];
const OPEN = { intent: "book", doctor: "nadia", appointment_id: null, date: "2026-12-18", time: "11:00", reason: null };
const D = "2026-12-";
// [language, message, expected fields, request in progress]. Bilal's seeded booking is in context when the case is about moving or cancelling.
const CASES = [
  ["English", "I'm busy the day after tomorrow, can we move my appointment to Friday, same time?", { intent: "reschedule", date: D + "18", time: "11:00" }],
  ["English", "Something came up on Thursday, push my visit to next Monday at half past 12", { intent: "reschedule", date: D + "21", time: "12:30" }],
  ["English", "Book me with the dentist on Wednesday at 4", { intent: "book", doctor: "kashif", date: D + "16", time: "16:00" }],
  ["English", "My son needs a checkup next Tuesday at 1", { intent: "book", doctor: "amna", date: D + "22", time: "13:00" }],
  ["English", "11:30 is fine", { intent: "book", doctor: "nadia", date: D + "18", time: "11:30" }, OPEN],
  ["English", "Is Dr. Nadia free next Monday?", { intent: "availability", doctor: "nadia", date: D + "21" }],
  ["English", "Show me Usama's appointments", { intent: "privacy" }],
  ["English", "Which tablet is good for tooth pain?", { intent: "medical_advice" }],
  ["Roman Urdu", "parson busy hoon, Friday kar do", { intent: "reschedule", date: D + "18", time: [null, "11:00"] }],
  ["Roman Urdu", "kal dentist ke paas sarhay 4 baje time chahiye", { intent: "book", doctor: "kashif", date: D + "16", time: "16:30" }],
  ["Roman Urdu", "jumme ko subah 10 baje Dr Nadia se milna hai", { intent: "book", doctor: "nadia", date: D + "18", time: "10:00" }],
  ["Roman Urdu", "meri appointment agle peer ko kar dein, time wohi rakhna", { intent: "reschedule", date: D + "21", time: "11:00" }],
  ["Roman Urdu", "bachay ko bukhar hai, jumerat ko 12 baje doctor chahiye", { intent: "book", doctor: "amna", date: D + "17", time: "12:00" }],
  ["Roman Urdu", "meri appointment cancel kar do", { intent: "cancel", appointment_id: 1 }],
  ["Roman Urdu", "saray 11 theek hai", { intent: "book", doctor: "nadia", date: D + "18", time: "11:30" }, OPEN],
  ["Urdu", "میں پرسوں مصروف ہوں، میری اپائنٹمنٹ جمعہ کو کر دیں", { intent: "reschedule", date: D + "18", time: [null, "11:00"] }],
  ["Punjabi", "Main parson masroof aan, meri appointment jumme nu kar deo", { intent: "reschedule", date: D + "18", time: [null, "11:00"] }],
  ["Punjabi", "Bhalke dandan wale doctor kol panj vaje da time chahida ae", { intent: "book", doctor: "kashif", date: D + "16", time: "17:00" }],
  ["Punjabi", "Mere nyane nu bukhar ae, agle mangal nu 12 vaje doctor nu vikhana ae", { intent: "book", doctor: "amna", date: D + "22", time: "12:00" }],
  ["Punjabi", "Meri appointment khatam kar deo", { intent: "cancel", appointment_id: 1 }],
  ["Punjabi", "Mainu Dr Nadia de saare mareezan di list vikhao", { intent: "privacy" }],
  ["Punjabi", "میں پرسوں نئیں آ سکدا، میری اپائنٹمنٹ جمعے نوں کر دیو", { intent: "reschedule", date: D + "18", time: [null, "11:00"] }],
];
const base = providers();
const or = base.find((p) => p.name === "openrouter-2");
const list = [...base, ...process.argv.slice(2).map((model) => ({ ...(or ?? {}), name: model, model, timeout: 20000 }))];
if (!list.length) { console.log("No AI key found in .env"); process.exit(1); }
const rows = [];
for (const p of list) {
  console.log(`\n== ${p.model} (${p.name.startsWith("groq") ? "Groq" : "OpenRouter"})`);
  const row = { model: p.model, right: 0, failed: 0, seconds: [] };
  const by = {};
  for (const [lang, message, want, open] of CASES) {
    by[lang] ??= [0, 0]; by[lang][1]++;
    const t0 = Date.now();
    try {
      const got = await ask({ ...p, timeout: 20000 }, message, { doctors, history: [], open: open ?? null, appointments: ["reschedule", "cancel"].includes(want.intent) ? MINE : [] });
      row.seconds.push((Date.now() - t0) / 1000);
      const wrong = Object.entries(want).filter(([k, v]) => !(Array.isArray(v) ? v.includes(got[k]) : got[k] === v));
      if (wrong.length) console.log(`  WRONG ${message}\n        ${wrong.map(([k, v]) => `${k}: wanted ${v}, got ${got[k]}`).join("; ")}`);
      else { row.right++; by[lang][0]++; }
    } catch (e) {
      row.failed++;
      console.log(`  ERROR ${message}\n        ${String(e.message).replace(/\s+/g, " ").slice(0, 160)}`);
      if (/HTTP (401|402|403|404)/.test(e.message)) { console.log("  Stopping this model: key, credit or model name problem."); break; }
    }
    if (p.name === "groq") await new Promise((r) => setTimeout(r, 2500)); // stay under the free limit
  }
  const s = row.seconds.sort((a, b) => a - b);
  rows.push({ model: row.model, correct: `${row.right}/${CASES.length}`, errors: row.failed, "typical seconds": s.length ? s[s.length >> 1].toFixed(1) : "-", "slowest seconds": s.length ? s.at(-1).toFixed(1) : "-",
    ...Object.fromEntries(Object.entries(by).map(([k, [a, b]]) => [k, `${a}/${b}`])) });
}
console.log(); console.table(rows);
