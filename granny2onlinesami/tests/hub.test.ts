/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from "vitest";
import { Hub } from "@/server/hub";
import type { LobbyState, ServerMsg } from "@/shared/protocol";

function setup() {
  const hub = new Hub();
  const cs = ["A", "B", "C", "D"].map((n) => {
    const { token, id } = hub.hello(n);
    const msgs: ServerMsg[] = [];
    hub.attach(token, (m) => msgs.push(m));
    return { n, token, id, msgs, send: (...m: any[]) => hub.handle(token, m), lobby: () => (msgs.filter((x) => x.t === "lobby").pop() as any)?.lobby as LobbyState | null };
  });
  return { hub, cs };
}
function fill(hub: Hub, cs: ReturnType<typeof setup>["cs"], isPrivate = true) {
  cs[0].send({ t: "create", name: "A", isPrivate });
  const code = cs[0].lobby()!.code;
  for (const c of cs.slice(1)) c.send({ t: "join", code, name: c.n });
  return code;
}
const runTicks = (hub: Hub, code: string, n: number) => { const r = (hub as any).rooms.get(code); for (let i = 0; i < n; i++) (hub as any).tickRoom(r); return r; };

describe("lobi ve rol seçimi (Hub)", () => {
  it("4 oyuncu hazır olunca geri sayım ve maç başlar; klasikte 1 avcı", () => {
    const { hub, cs } = setup(); const code = fill(hub, cs);
    expect(cs[0].lobby()!.players).toHaveLength(4);
    for (const c of cs) c.send({ t: "ready", ready: true });
    expect(cs[0].lobby()!.phase).toBe("countdown");
    runTicks(hub, code, 30 * 6);
    const starts = cs.map((c) => c.msgs.find((m) => m.t === "start") as any);
    expect(starts.every(Boolean)).toBe(true);
    expect(starts.filter((s) => s.role === "hunter")).toHaveLength(1);
  });
  it("çifte av: 2 avcı; ev sahibi seçimi özel odada uygulanır", () => {
    const { hub, cs } = setup(); const code = fill(hub, cs);
    cs[0].send({ t: "settings", settings: { mode: "double", hunterSelect: "host" } });
    cs[0].send({ t: "pick", ids: [cs[2].id, cs[3].id] });
    for (const c of cs) c.send({ t: "ready", ready: true });
    runTicks(hub, code, 30 * 6);
    const roles = cs.map((c) => (c.msgs.find((m) => m.t === "start") as any).role);
    expect(roles).toEqual(["survivor", "survivor", "hunter", "hunter"]);
  });
  it("gönüllü seçimi ve eksik avcıyı rastgele doldurma", () => {
    const { hub, cs } = setup(); const code = fill(hub, cs);
    cs[0].send({ t: "settings", settings: { mode: "double", hunterSelect: "volunteer" } });
    cs[1].send({ t: "volunteer", volunteer: true });
    for (const c of cs) c.send({ t: "ready", ready: true });
    runTicks(hub, code, 30 * 6);
    const roles = cs.map((c) => (c.msgs.find((m) => m.t === "start") as any).role);
    expect(roles[1]).toBe("hunter"); expect(roles.filter((r) => r === "hunter")).toHaveLength(2);
  });
  it("herkese açık odada ev sahibi seçimi ve can ayarı reddedilir; özel odada can 1–5", () => {
    const { hub, cs } = setup();
    cs[0].send({ t: "quick", name: "A" });
    cs[0].send({ t: "settings", settings: { hunterSelect: "host", lives: 5 } });
    expect(cs[0].lobby()!.settings.hunterSelect).toBe("random"); expect(cs[0].lobby()!.settings.lives).toBe(3);
    cs[1].send({ t: "quick", name: "B" });
    expect(cs[1].lobby()!.code).toBe(cs[0].lobby()!.code);
    const priv = setup(); fill(priv.hub, priv.cs);
    priv.cs[0].send({ t: "settings", settings: { lives: 99 } }); expect(priv.cs[0].lobby()!.settings.lives).toBe(5);
    priv.cs[0].send({ t: "settings", settings: { lives: 0 } }); expect(priv.cs[0].lobby()!.settings.lives).toBe(1);
    void hub;
  });
  it("maç başladıktan sonra katılım reddedilir; rövanş lobiye döner", () => {
    const { hub, cs } = setup(); const code = fill(hub, cs);
    for (const c of cs) c.send({ t: "ready", ready: true });
    const room = runTicks(hub, code, 30 * 6);
    const late = hub.hello("E"); const lm: ServerMsg[] = []; hub.attach(late.token, (m) => lm.push(m));
    hub.handle(late.token, [{ t: "join", code, name: "E" }]);
    expect(lm.some((m) => m.t === "error" && (m as any).message === "err.inProgress")).toBe(true);
    room.match.now = 479.9; for (let i = 0; i < 200; i++) (hub as any).tickRoom(room);
    expect(room.phase).toBe("ended");
    expect(cs[0].msgs.some((m) => m.t === "results")).toBe(true);
    cs[1].send({ t: "rematch" });
    expect(cs[1].lobby()!.phase).toBe("lobby");
  });
  it("dolu odaya 5. oyuncu giremez", () => {
    const { hub, cs } = setup(); const code = fill(hub, cs);
    const e = hub.hello("E"); const m: ServerMsg[] = []; hub.attach(e.token, (x) => m.push(x));
    hub.handle(e.token, [{ t: "join", code, name: "E" }]);
    expect(m.some((x) => x.t === "error" && (x as any).message === "err.roomFull")).toBe(true);
  });
});
