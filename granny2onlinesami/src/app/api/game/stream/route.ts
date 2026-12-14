import { getHub } from "@/server/hub";
import type { ServerMsg } from "@/shared/protocol";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Sunucu -> istemci: Server-Sent Events akışı (anlık görüntüler, sesler, gürültü işaretleri, lobi). */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  const hub = getHub();
  if (!hub.hasToken(token)) return new Response("oturum yok", { status: 410 });
  const enc = new TextEncoder();
  let detach: (() => void) | null | undefined;
  let hb: ReturnType<typeof setInterval> | undefined;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const close = () => {
        if (closed) return;
        closed = true;
        if (hb) clearInterval(hb);
        detach?.();
        try { controller.close(); } catch { /* zaten kapalı */ }
      };
      const send = (m: ServerMsg) => {
        if (closed) return;
        try { controller.enqueue(enc.encode(`data: ${JSON.stringify(m)}\n\n`)); } catch { close(); }
      };
      controller.enqueue(enc.encode("retry: 1500\n\n"));
      detach = hub.attach(token, send);
      hb = setInterval(() => { try { controller.enqueue(enc.encode(": hb\n\n")); } catch { close(); } }, 10000);
      req.signal.addEventListener("abort", close);
    },
    cancel() { if (hb) clearInterval(hb); detach?.(); },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
      ...(process.env.GAME_ALLOWED_ORIGIN ? { "Access-Control-Allow-Origin": process.env.GAME_ALLOWED_ORIGIN } : {}),
    },
  });
}
