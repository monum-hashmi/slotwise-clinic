"use client";
// Plain working screens for the first deploy. Hafsa: redesign freely, keep the api() calls.
import { useCallback, useEffect, useState } from "react";
import Chat from "@/components/Chat";
import { api, getToken, setToken } from "@/lib/client";

const btn = "rounded bg-teal-700 px-3 py-2 text-white disabled:opacity-50";
const input = "rounded border border-stone-300 bg-white px-3 py-2";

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
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-xl font-bold">ShifaCare Family Clinic</h1><p>Clinic date: {me.clinicDateLabel}</p></div>
        <div className="flex items-center gap-3"><span>{me.user.name}</span>
          <button className={btn} onClick={() => { setToken(null); setMe(null); }}>Log out</button></div>
      </header>
      {me.user.role === "patient" ? <Patient /> : <Schedule admin={me.user.role === "admin"} />}
    </main>
  );
}

function Login({ onDone }: { onDone: () => void }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className="mx-auto mt-20 flex max-w-sm flex-col gap-3 p-4" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError("");
      const f = new FormData(e.currentTarget);
      const r = await api("login", { email: f.get("email"), password: f.get("password") });
      setBusy(false);
      if (!r.ok) return setError(r.error);
      setToken(r.token); onDone();
    }}>
      <h1 className="text-xl font-bold">ShifaCare Family Clinic</h1>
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
      <section className="order-first md:order-none"><h2 className="font-bold">My appointments</h2>
        {appts && !appts.length && <p>You have no appointments.</p>}
        {appts?.map((a) => <p key={a.id} className="border-b border-stone-200 py-2">{a.doctor}<br />{a.start} ({a.status})</p>)}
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
      <div className="overflow-x-auto"><table className="w-full text-left">
        <thead><tr>{["Patient", "Doctor", "Date and time", "Status", "History"].map((h) => <th key={h} className="p-2">{h}</th>)}</tr></thead>
        <tbody>{shown.map((r) => <tr key={r.id} className="border-t border-stone-200 align-top"><td className="p-2">{r.patient}</td><td className="p-2">{r.doctor}</td><td className="p-2">{r.start}</td><td className="p-2">{r.status}</td>
          <td className="p-2">{r.history.map((h: any, i: number) => <div key={i}>{h.action === "RESCHEDULED" ? `Rescheduled from ${h.oldStart} to ${h.newStart} by ${h.by}` : `${h.action === "BOOKED" ? "Booked" : "Cancelled"} by ${h.by}`}</div>)}</td></tr>)}</tbody>
      </table></div>
      {!shown.length && <p>No appointments match.</p>}
    </section>
  );
}
