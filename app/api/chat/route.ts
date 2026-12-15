import { fail, route } from "@/lib/auth";
import { pendingProposal } from "@/lib/booking";
import { handleMessage, loadMessages, saveMessage } from "@/lib/chat";
import { query } from "@/lib/db";
export const maxDuration = 45;

export const GET = route(["patient"], async (_req, user) => {
  const [messages, pending] = await Promise.all([loadMessages(user.id), pendingProposal(user.id)]);
  return Response.json({ ok: true, messages, pendingId: pending?.id ?? null });
});

/** Streams one JSON object per line: {type:"status"} while working, then one {type:"reply"}. */
export const POST = route(["patient"], async (req, user) => {
  const b = await req.json().catch(() => ({}));
  const message = typeof b.message === "string" ? b.message.trim() : "";
  if (!message || message.length > 500) return fail(400, "Please type a message of up to 500 characters.");
  const pick = typeof b.pick === "string" && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(b.pick) ? b.pick : null;
  // Protects the AI credit: the live link is public.
  const [{ n }] = await query("select count(*)::int n from messages where user_id=$1 and role='user' and created_at > now() - interval '1 minute'", [user.id]);
  if (n >= 20) return fail(429, "Too many messages. Please wait a minute and try again.");

  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(c) {
      const send = (o: object) => { try { c.enqueue(enc.encode(JSON.stringify(o) + "\n")); } catch { /* the patient closed the page */ } };
      try {
        const { saved, ...reply } = (await handleMessage(user.id, message, pick, (text) => send({ type: "status", text }))) as any;
        if (!saved) { const { text, ...meta } = reply; await saveMessage(user.id, "assistant", text, meta); }
        send({ type: "reply", ...reply });
      } catch (e) {
        console.error(e);
        send({ type: "reply", tone: "error", text: "Something went wrong on our side. Please check My appointments and try again." });
      }
      try { c.close(); } catch { /* already closed */ }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store, no-transform", "x-accel-buffering": "no" } });
});
