// Browser helper. sessionStorage is per tab, so a patient and reception can be open side by side.
export const getToken = () => sessionStorage.getItem("token");
export const setToken = (t: string | null) => (t ? sessionStorage.setItem("token", t) : sessionStorage.removeItem("token"));
export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  try {
    const res = await fetch(`/api/${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${getToken() ?? ""}` },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
    return await res.json();
  } catch {
    return { ok: false, error: "Cannot reach the clinic server. Check your internet and try again." } as T;
  }
}

export type ChatReply = { text: string; tone?: "success" | "error" | "emergency"; proposal?: any; slots?: { start: string; label: string }[] };
/** Sends a chat message. onStatus runs for every loading step; the final reply is returned. */
export async function sendChat(message: string, pick: string | undefined, onStatus: (text: string) => void): Promise<ChatReply> {
  const lost: ChatReply = { tone: "error", text: "The connection was lost. Please check My appointments and try again." };
  try {
    const res = await fetch("/api/chat", {
      method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${getToken() ?? ""}` },
      body: JSON.stringify({ message, pick }),
    });
    if (!res.ok || !res.body) return { tone: "error", text: (await res.json()).error ?? lost.text };
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return lost;
      buffer += value;
      const lines = buffer.split("\n");
      buffer = lines.pop()!;
      for (const line of lines) {
        const event = JSON.parse(line);
        if (event.type === "status") onStatus(event.text);
        else return event;
      }
    }
  } catch {
    return lost;
  }
}
