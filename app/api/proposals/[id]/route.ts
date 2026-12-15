import { fail, route } from "@/lib/auth";
import { answerCard } from "@/lib/chat";
// The Confirm and Cancel buttons. A typed "yes" or "no" in the chat calls the same answerCard().
export const POST = route<{ params: Promise<{ id: string }> }>(["patient"], async (req, user, ctx) => {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return fail(400, "Unknown request.");
  const { action } = await req.json().catch(() => ({}));
  if (action !== "confirm" && action !== "cancel") return fail(400, "Unknown action.");
  return Response.json(await answerCard(user.id, id, action === "confirm"));
});
