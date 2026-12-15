"use client";
// Working chat. Restyle freely; keep send(), answer() and the role/aria attributes.
import { useCallback, useEffect, useRef, useState } from "react";
import { api, sendChat, type ChatReply } from "@/lib/client";

type Msg = ChatReply & { id: string; role: "user" | "assistant" };
const EXAMPLES = ["Show my appointments", "Book the dentist on Friday at 4", "Parson busy hoon, Friday kar do"];
const newId = () => Math.random().toString(36).slice(2);

export default function Chat({ onChange }: { onChange: () => void }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [steps, setSteps] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const working = useRef(false);

  const load = useCallback(async () => {
    if (working.current) return;
    const r = await api("chat");
    if (!r.ok || working.current) return;
    setMessages(r.messages.map((m: any) => ({ id: String(m.id), role: m.role, text: m.content, ...m.meta })));
    setPendingId(r.pendingId);
  }, []);
  // Reload when the tab is opened again, so a reset by reception also clears this chat.
  useEffect(() => { load(); window.addEventListener("focus", load); return () => window.removeEventListener("focus", load); }, [load]);
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [messages, steps]);

  const start = () => { working.current = true; setBusy(true); };
  const finish = (reply: ChatReply) => {
    setMessages((m) => [...m, { ...reply, id: newId(), role: "assistant" }]);
    setSteps([]); setBusy(false); working.current = false;
    onChange(); setTimeout(() => box.current?.focus());
  };
  async function send(message: string, pick?: string) {
    if (!message.trim() || working.current) return;
    start(); setText(""); setSteps(["Reading your message..."]);
    setMessages((m) => [...m, { id: newId(), role: "user", text: message }]);
    const reply = await sendChat(message, pick, (s) => setSteps((all) => [...all, s]));
    const state = await api("chat");
    if (state.ok) setPendingId(state.pendingId);
    finish(reply);
  }
  async function answer(id: string, action: "confirm" | "cancel") {
    if (working.current) return;
    start(); setSteps([action === "confirm" ? "Saving your change..." : "Closing this request..."]);
    const r = await api(`proposals/${id}`, { action });
    if (!r.error) setPendingId(null);
    finish(r.error ? { tone: "error", text: r.error } : r);
  }

  const lastId = messages.at(-1)?.id;
  const tone = { success: "border-green-700 bg-green-50", error: "border-amber-600 bg-amber-50", emergency: "border-red-700 bg-red-50 font-semibold" };
  return (
    <section className="flex h-[70vh] min-w-0 flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
      <div role="log" aria-live="polite" className="flex-1 space-y-3 overflow-y-auto p-4">
        {!messages.length && <div className="space-y-2"><p>Tell me what you need, in English or Roman Urdu.</p>
          {EXAMPLES.map((x) => <button key={x} disabled={busy} className="mr-2 rounded-full border border-teal-700 px-3 py-1 text-sm text-teal-800 hover:bg-teal-50" onClick={() => send(x)}>{x}</button>)}</div>}
        {messages.map((m) => (
          <div key={m.id} className={m.role === "user" ? "text-right" : ""}>
            <div className={`inline-block max-w-[85%] whitespace-pre-line rounded-2xl border px-4 py-2 text-left shadow-sm ${m.role === "user" ? "border-teal-700 bg-teal-700 text-white" : m.tone ? tone[m.tone] : "border-stone-200 bg-stone-50"}`}>{m.text}</div>
            {m.proposal && m.proposal.id === pendingId && (
              <div className="mt-2 max-w-[85%] space-y-2 rounded-2xl border-2 border-teal-700 bg-teal-50 p-4 shadow-sm">
                <p className="font-bold">{m.proposal.doctor}</p>
                {m.proposal.oldStart && <p>{m.proposal.type === "cancel" ? "Cancel: " : "From: "}{m.proposal.oldStart}</p>}
                {m.proposal.newStart && <p>{m.proposal.type === "book" ? "New: " : "To: "}{m.proposal.newStart}</p>}
                <button disabled={busy} className="rounded-lg bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800 disabled:opacity-50" onClick={() => answer(m.proposal.id, "confirm")}>Confirm</button>
                <button disabled={busy} className="ml-3 px-3 py-2 underline disabled:opacity-50" onClick={() => answer(m.proposal.id, "cancel")}>{m.proposal.type === "cancel" ? "Keep it" : "Cancel"}</button>
              </div>)}
            {m.id === lastId && !!m.slots?.length && <div className="mt-2 flex flex-wrap gap-2">
              {m.slots.map((s) => <button key={s.start} disabled={busy} className="rounded-full border border-teal-700 bg-white px-3 py-1 text-sm text-teal-800 hover:bg-teal-50 disabled:opacity-50" onClick={() => send(s.label, s.start)}>{s.label}</button>)}</div>}
          </div>))}
        {!!steps.length && <div role="status" className="space-y-1 text-stone-600">{steps.map((s, i) => <p key={i}>{i === steps.length - 1 ? "⏳" : "✓"} {s}</p>)}</div>}
        <div ref={end} />
      </div>
      <form className="flex gap-2 border-t border-stone-200 bg-stone-50 p-3" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <input ref={box} aria-label="Message" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="e.g. Move my appointment to Friday" className="min-w-0 flex-1 rounded-full border border-stone-300 bg-white px-4 py-2 focus:outline-none focus:ring-2 focus:ring-teal-600" />
        <button disabled={busy || !text.trim()} className="rounded-full bg-teal-700 px-5 py-2 font-medium text-white hover:bg-teal-800 disabled:opacity-50">Send</button>
      </form>
    </section>
  );
}
