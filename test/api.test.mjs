// Runs the judge's checks against a running app. WARNING: it resets the demo data.
// npm run test:api                      -> http://localhost:3000
// npm run test:api -- https://your.app  -> the live link
import assert from "node:assert/strict";
const BASE = (process.argv[2] || "http://localhost:3000").replace(/\/$/, "");
const call = async (token, path, body) => {
  const r = await fetch(`${BASE}/api/${path}`, { method: body ? "POST" : "GET", body: body && JSON.stringify(body),
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` } });
  return { status: r.status, ...(await r.json()) };
};
const login = async (n, password = "Demo123!") => (await call("", "login", { email: `${n}@shifacare.example`, password })).token;
let passed = 0;
const test = async (name, fn) => { await call(T.reception, "reset", {}); await fn(); passed++; console.log("ok  ", name); };
const T = {};
for (const n of ["reception", "bilal", "usama", "rabia", "hira", "nadia", "kashif", "amna"]) assert.ok((T[n] = await login(n)), `login ${n}`);
const mine = async (n) => (await call(T[n], "appointments")).appointments;
const book = (n, doctorId, date, time) => call(T[n], "proposals", { type: "book", doctorId, date, time });
const move = async (n, date, time) => call(T[n], "proposals", { type: "reschedule", appointmentId: (await mine(n))[0].id, date, time });
const answer = (n, r, action = "confirm") => call(T[n], `proposals/${r.proposal.id}`, { action });
const starts = (r) => r.alternatives.map((a) => a.start);

await test("seed data is exact", async () => {
  const all = (await call(T.reception, "appointments")).appointments.map((a) => `${a.patient}|${a.doctor_id}|${a.start}|${a.status}`);
  assert.deepEqual(all.sort(), ["Bilal Hassan|nadia|2026-12-17 11:00|BOOKED", "Rabia Anwar|amna|2026-12-17 11:00|BOOKED", "Usama Tariq|kashif|2026-12-16 16:00|BOOKED"]);
  assert.equal((await mine("hira")).length, 0);
});
await test("wrong password and missing login are refused", async () => {
  assert.equal(await login("hira", "demo123!"), undefined);
  assert.equal((await call("bad.1.token", "appointments")).status, 401);
});
await test("reschedule: nothing changes before confirm, then reception sees it and the old slot is free", async () => {
  const p = await move("bilal", "2026-12-18", "11:00");
  assert.equal((await mine("bilal"))[0].start, "2026-12-17 11:00");
  assert.equal((await answer("bilal", p)).ok, true);
  assert.equal((await mine("bilal"))[0].start, "2026-12-18 11:00");
  const row = (await call(T.reception, "appointments")).appointments.find((a) => a.patient === "Bilal Hassan");
  assert.deepEqual(row.history, [{ action: "RESCHEDULED", oldStart: "2026-12-17 11:00", newStart: "2026-12-18 11:00", by: "patient" }]);
  assert.equal((await book("hira", "nadia", "2026-12-17", "11:00")).ok, true);
  const taken = await book("hira", "nadia", "2026-12-18", "11:00");
  assert.equal(taken.code, "SLOT_TAKEN");
  assert.deepEqual(starts(taken).slice(0, 2), ["2026-12-18 10:30", "2026-12-18 11:30"]);
  assert.ok(!JSON.stringify(taken).includes("Bilal"));
  assert.equal((await answer("hira", await book("hira", "nadia", "2026-12-18", "11:30"))).ok, true);
});
await test("cancel on the card leaves data unchanged and closes the card", async () => {
  const p = await move("bilal", "2026-12-18", "11:00");
  await answer("bilal", p, "cancel");
  assert.equal((await answer("bilal", p)).code, "NOT_PENDING");
  assert.equal((await mine("bilal"))[0].start, "2026-12-17 11:00");
});
await test("pack example: dentist Wednesday 16:00 is already taken", async () => {
  assert.deepEqual(starts(await book("hira", "kashif", "2026-12-16", "16:00")), ["2026-12-16 15:30", "2026-12-16 16:30", "2026-12-18 16:00"]);
});
await test("closed, not working, outside hours, past, bad slot, bad date", async () => {
  for (const [d, date, time, code] of [["nadia", "2026-12-19", "11:00", "CLOSED"], ["kashif", "2026-12-15", "16:00", "NOT_WORKING"], ["amna", "2026-12-18", "11:00", "NOT_WORKING"],
    ["nadia", "2026-12-18", "13:00", "OUTSIDE_HOURS"], ["nadia", "2026-12-18", "09:30", "OUTSIDE_HOURS"], ["nadia", "2026-12-14", "11:00", "PAST"], ["nadia", "2026-12-18", "11:15", "BAD_SLOT"], ["nadia", "2026-02-30", "11:00", "BAD_DATE"]])
    assert.equal((await book("hira", d, date, time)).code, code, `${d} ${date} ${time}`);
  assert.equal(starts(await book("hira", "nadia", "2026-12-19", "11:00"))[0], "2026-12-21 11:00");
  assert.equal((await book("hira", "nadia", "2026-12-18", "12:30")).ok, true);
});
await test("two patients confirm the same slot together: exactly one wins", async () => {
  for (let i = 0; i < 5; i++) {
    const time = ["10:00", "10:30", "11:00", "11:30", "12:00"][i];
    const [a, b] = [await book("hira", "nadia", "2026-12-21", time), await book("usama", "nadia", "2026-12-21", time)];
    const r = await Promise.all([answer("hira", a), answer("usama", b)]);
    assert.equal(r.filter((x) => x.ok).length, 1);
    assert.equal(r.find((x) => !x.ok).code, "SLOT_TAKEN");
  }
});
await test("double click books once", async () => {
  const p = await book("hira", "nadia", "2026-12-21", "10:00");
  await Promise.all([answer("hira", p), answer("hira", p), answer("hira", p)]);
  assert.equal((await mine("hira")).length, 1);
});
await test("cancelled slot can be booked again", async () => {
  const p = await call(T.bilal, "proposals", { type: "cancel", appointmentId: (await mine("bilal"))[0].id });
  await answer("bilal", p);
  assert.equal((await answer("hira", await book("hira", "nadia", "2026-12-17", "11:00"))).ok, true);
});
await test("a patient cannot touch or see another patient's data", async () => {
  const p = await move("bilal", "2026-12-18", "11:00");
  assert.equal((await answer("hira", p)).code, "NOT_FOUND");
  assert.equal((await call(T.hira, "proposals", { type: "cancel", appointmentId: (await mine("bilal"))[0].id })).code, "NOT_FOUND");
  assert.equal((await call(T.hira, "reset", {})).status, 403);
  assert.ok((await call(T.nadia, "appointments")).appointments.every((a) => a.doctor_id === "nadia"));
});
await call(T.reception, "reset", {});
console.log(`\n${passed} checks passed. Demo data is back to the seed.`);
