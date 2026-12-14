import { getHub } from "@/server/hub";
import type { ClientMsg } from "@/shared/protocol";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** İstemci -> sunucu: oturum açma ve komut paketleri. */
const cors = (): Record<string, string> => {
  const o = process.env.GAME_ALLOWED_ORIGIN;
  return o ? { "Access-Control-Allow-Origin": o, "Access-Control-Allow-Headers": "content-type", "Access-Control-Allow-Methods": "POST, GET, OPTIONS" } : {};
};
export async function OPTIONS() { return new Response(null, { status: 204, headers: cors() }); }

export async function POST(req: Request) {
  let body: { token?: string; name?: string; msgs?: ClientMsg[] };
  try { body = await req.json(); } catch { return Response.json({ ok: false }, { status: 400, headers: cors() }); }
  const hub = getHub();
  if (!body.token) {
    const { token, id } = hub.hello(body.name ?? "");
    return Response.json({ ok: true, token, id }, { headers: cors() });
  }
  if (!hub.hasToken(body.token)) return Response.json({ ok: false, error: "session" }, { status: 410, headers: cors() });
  hub.handle(body.token, body.msgs ?? []);
  return Response.json({ ok: true }, { headers: cors() });
}
