"use client";
// Plain working screens for the first deploy. Hafsa: redesign freely, keep the api() calls.
import { useCallback, useEffect, useState } from "react";
import Chat from "@/components/Chat";
import { api, getToken, setToken } from "@/lib/client";

const btn = "rounded-lg bg-teal-700 px-4 py-2 font-medium text-white shadow-sm transition hover:bg-teal-800 disabled:opacity-50";
const input = "rounded-lg border border-stone-300 bg-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-teal-600";
const pill = (s: string) => `rounded-full px-2 py-0.5 text-xs font-semibold ${s === "BOOKED" ? "bg-teal-100 text-teal-800" : "bg-stone-200 text-stone-600"}`;

export default function Page() {
  const [me, setMe] = useState<any>(null);
  const [ready, setReady] = useState(false);
  const load = useCallback(async () => {
    const r = getToken() ? await api("me") : null;
    setMe(r?.ok ? r : null);
    setReady(true);
  }, []);
  useEffect(() => { load(); }, [load]);
  if (!ready) return <p className="p-6">Loading...</p>;
  if (!me) return <Login onDone={load} />;
  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-teal-700 to-teal-600 p-4 text-white shadow-md">
        <div className="flex items-center gap-3"><div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-lg font-bold text-teal-700">SC</div>
          <div><h1 className="text-xl font-bold">ShifaCare Family Clinic</h1><p className="text-sm text-teal-50">Clinic date: {me.clinicDateLabel}</p></div></div>
        <div className="flex items-center gap-3"><span className="text-sm"><span className="font-semibold">{me.user.name}</span> <span className="rounded-full bg-white/20 px-2 py-0.5 text-xs capitalize">{me.user.role === "admin" ? "reception" : me.user.role}</span></span>
          <button className="rounded-lg bg-white px-3 py-2 text-sm font-medium text-teal-800 hover:bg-teal-50" onClick={() => { setToken(null); setMe(null); }}>Log out</button></div>
      </header>
      {me.user.role === "patient" ? <Patient /> : <Schedule admin={me.user.role === "admin"} />}
    </main>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className="mx-auto mt-16 flex max-w-sm flex-col gap-4 rounded-2xl bg-white p-6 shadow-lg" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError("");
      const f = new FormData(e.currentTarget);
      const r = await api("login", { email: f.get("email"), password: f.get("password") });
      setBusy(false);
      if (!r.ok) return setError(r.error);
      setToken(r.token); onDone();
    }}>
      <div className="text-center"><div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-teal-700 text-lg font-bold text-white">SC</div>
        <h1 className="text-xl font-bold">ShifaCare Family Clinic</h1><p className="text-sm text-stone-500">Book, move or cancel appointments by chat</p></div>
      <label className="flex flex-col">Email<input name="email" type="email" autoComplete="username" required className={input} /></label>
      <label className="flex flex-col">Password<input name="password" type="password" autoComplete="current-password" required className={input} /></label>
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <button className={btn} disabled={busy}>{busy ? "Logging in..." : "Log in"}</button>
    </form>
  );
}

function Patient() {
  const [appts, setAppts] = useState<any[] | null>(null);
  const refresh = useCallback(async () => { const r = await api("appointments"); if (r.ok) setAppts(r.appointments); }, []);
  useEffect(() => { refresh(); const t = setInterval(refresh, 8000); return () => clearInterval(t); }, [refresh]);
  return (
    <div className="grid gap-6 md:grid-cols-[1fr_280px]">
      <Chat onChange={refresh} />
      <section className="order-first h-fit rounded-2xl bg-white p-4 shadow-sm md:order-none"><h2 className="mb-2 font-bold text-teal-800">My appointments</h2>
        {appts && !appts.length && <p className="text-stone-500">You have no appointments.</p>}
        {appts?.map((a) => <div key={a.id} className="border-b border-stone-100 py-2 last:border-0"><p className="font-medium">{a.doctor}</p><p className="text-sm text-stone-600">{a.start} <span className={pill(a.status)}>{a.status}</span></p></div>)}
      </section>
    </div>
  );
}

function Schedule({ admin }: { admin: boolean }) {
  const [rows, setRows] = useState<any[]>([]);
  const [doctor, setDoctor] = useState("");
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const refresh = useCallback(async () => { const r = await api("appointments"); if (r.ok) setRows(r.appointments); else setNote(r.error); }, []);
  useEffect(() => { refresh(); const t = setInterval(refresh, 5000); return () => clearInterval(t); }, [refresh]);
  const shown = rows.filter((r) => (!doctor || r.doctor_id === doctor) && (!date || r.start.startsWith(date)));
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap gap-3">
        {admin && <select aria-label="Filter by doctor" className={input} value={doctor} onChange={(e) => setDoctor(e.target.value)}>
          <option value="">All doctors</option><option value="nadia">Dr. Nadia Rehman</option><option value="kashif">Dr. Kashif Mir</option><option value="amna">Dr. Amna Farooq</option></select>}
        <input type="date" aria-label="Filter by date" className={input} value={date} onChange={(e) => setDate(e.target.value)} />
        {admin && <button className={btn} onClick={async () => { setNote("Resetting..."); const r = await api("reset", {}); setNote(r.message ?? r.error); refresh(); }}>Reset demo data</button>}
      </div>
      {note && <p role="status">{note}</p>}
      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm"><table className="w-full text-left text-sm">
        <thead className="bg-teal-700 text-white"><tr>{["Patient", "Doctor", "Date and time", "Status", "History"].map((h) => <th key={h} className="p-2">{h}</th>)}</tr></thead>
        <tbody>{shown.map((r) => <tr key={r.id} className="border-t border-stone-200 align-top"><td className="p-2">{r.patient}</td><td className="p-2">{r.doctor}</td><td className="p-2">{r.start}</td><td className="p-2"><span className={pill(r.status)}>{r.status}</span></td>
          <td className="p-2">{r.history.map((h: any, i: number) => <div key={i}>{h.action === "RESCHEDULED" ? `Rescheduled from ${h.oldStart} to ${h.newStart} by ${h.by}` : `${h.action === "BOOKED" ? "Booked" : "Cancelled"} by ${h.by}`}</div>)}</td></tr>)}</tbody>
      </table></div>
      {!shown.length && <p>No appointments match.</p>}
    </section>
  );
}
