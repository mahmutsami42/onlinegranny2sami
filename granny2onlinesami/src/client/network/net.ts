// Ağ katmanı: POST (komutlar, güvenilir olaylar) + SSE (sunucu akışı). Mikrofon / ses sohbeti yoktur.
import type { ClientMsg, ServerMsg } from "@/shared/protocol";

type Listener = (m: ServerMsg) => void;
/** Boş = aynı köken. Ayrı bir sunucuya dağıtıldığında NEXT_PUBLIC_GAME_SERVER_URL ayarlanır (sunucuda GAME_ALLOWED_ORIGIN ile CORS açılır). */
const BASE = (process.env.NEXT_PUBLIC_GAME_SERVER_URL ?? "").replace(/\/$/, "");

export class Net {
  token: string | null = null;
  id = "";
  status: "idle" | "connecting" | "online" | "lost" = "idle";
  private es: EventSource | null = null;
  private listeners = new Set<Listener>();
  private queue: ClientMsg[] = [];
  private inflight = false;
  private statusCbs = new Set<(s: Net["status"]) => void>();
  rtt = 0;

  on(fn: Listener) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  onStatus(fn: (s: Net["status"]) => void) { this.statusCbs.add(fn); return () => { this.statusCbs.delete(fn); }; }
  private setStatus(s: Net["status"]) { this.status = s; this.statusCbs.forEach((f) => f(s)); }
  private emit(m: ServerMsg) { this.listeners.forEach((f) => f(m)); }

  async connect(name: string) {
    this.setStatus("connecting");
    const res = await fetch(`${BASE}/api/game`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name }) });
    const j = (await res.json()) as { ok: boolean; token: string; id: string };
    this.token = j.token; this.id = j.id;
    this.open();
  }
  private open() {
    this.es?.close();
    const es = new EventSource(`${BASE}/api/game/stream?token=${this.token}`);
    this.es = es;
    es.onopen = () => this.setStatus("online");
    es.onmessage = (e) => { try { this.emit(JSON.parse(e.data) as ServerMsg); } catch { /* bozuk paket */ } };
    es.onerror = () => {
      if (es.readyState === EventSource.CLOSED) { this.setStatus("lost"); this.emit({ t: "error", message: "err.lost" }); }
      else this.setStatus("connecting");
    };
  }
  send(m: ClientMsg) {
    if (!this.token) return;
    if (m.t === "cmds") {
      const q = this.queue.find((x) => x.t === "cmds") as Extract<ClientMsg, { t: "cmds" }> | undefined;
      if (q) { q.cmds.push(...m.cmds); if (q.cmds.length > 30) q.cmds.splice(0, q.cmds.length - 30); return this.flush(); }
      this.queue.push({ t: "cmds", cmds: [...m.cmds] });
    } else this.queue.push(m);
    this.flush();
  }
  private flush() {
    if (this.inflight || !this.queue.length || !this.token) return;
    const batch = this.queue.splice(0);
    this.inflight = true;
    const t0 = performance.now();
    fetch(`${BASE}/api/game`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: this.token, msgs: batch }), keepalive: true })
      .then((r) => { if (r.status === 410) { this.setStatus("lost"); this.emit({ t: "error", message: "err.lost" }); } this.rtt = this.rtt * 0.8 + (performance.now() - t0) * 0.2; })
      .catch(() => { /* geçici ağ hatası */ })
      .finally(() => { this.inflight = false; this.flush(); });
  }
  close() { this.es?.close(); this.es = null; this.listeners.clear(); }
}
