import type { NextRequest } from "next/server";
import { requireMember } from "@/server/campaigns";
import { newId } from "@/server/db";
import { rollHistory } from "@/server/dice/rolls";
import { joinRoom, participants } from "@/server/dice/room";
import { AppError } from "@/server/errors";
import { getCurrentUser } from "@/server/session";

/**
 * Canal ao vivo da mesa (Server-Sent Events). Cada aba aberta mantém uma conexão;
 * o servidor envia as rolagens, a lista de quem está na sala e o histórico inicial.
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/mesa/[id]/eventos">) {
  const { id } = await ctx.params;
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 401 });
  let role: "master" | "player";
  try {
    role = requireMember(user.id, id).role;
  } catch (e) {
    if (e instanceof AppError) return new Response(null, { status: 404 });
    throw e;
  }

  const encoder = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let open = true;
      const write = (chunk: string) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };
      const send = (event: string, data: unknown) => write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);

      send("hello", { history: rollHistory(user.id, id), participants: participants(id) });
      const leave = joinRoom(id, {
        id: newId(),
        userId: user.id,
        name: user.name,
        role,
        send,
        close: () => cleanup(),
      });
      // Comentário periódico: mantém a conexão viva através de proxies.
      const ping = setInterval(() => write(": ping\n\n"), 20_000);
      cleanup = () => {
        if (!open) return;
        open = false;
        clearInterval(ping);
        leave();
        try {
          controller.close();
        } catch {
          // já fechado
        }
      };
      req.signal.addEventListener("abort", () => cleanup());
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      // no-transform: impede a compressão de segurar os eventos.
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
