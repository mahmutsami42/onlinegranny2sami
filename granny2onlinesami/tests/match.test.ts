/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from "vitest";
import { Match } from "@/server/match";
import type { ServerMsg } from "@/shared/protocol";

function make(mode: "classic" | "double" = "classic", lives = 3) {
  const log: Record<string, ServerMsg[]> = {};
  const ids = mode === "classic" ? ["h1", "s1", "s2", "s3"] : ["h1", "h2", "s1", "s2"];
  const m = new Match({
    players: ids.map((id) => ({ id, name: id, role: id.startsWith("h") ? "hunter" : "survivor", isDummy: false })),
    settings: { mode, hunterSelect: "random", lives }, seed: 7, emit: (id, msg) => { (log[id] ??= []).push(msg); },
  });
  const P = (id: string) => (m as any).players.get(id);
  let seq = 0;
  const run = (sec: number, cmdFor?: (id: string) => any) => {
    for (let i = 0; i < Math.round(sec * 30); i++) {
      if (cmdFor) for (const id of ids) { const c = cmdFor(id); if (c) m.onCmds(id, [{ seq: ++seq, pitch: 0, ...c }]); }
      m.tick();
    }
  };
  return { m, log, P, run, ids };
}
const place = (p: any, x: number, y: number, z: number) => { p.x = x; p.y = y; p.z = z; };

describe("hareket ve gürültü", () => {
  it("Shift tam yarı hızda yürütür ve ayak izi işareti üretmez", () => {
    const a = make(); place(a.P("s1"), -6, 0, 16);
    a.run(1, (id) => (id === "s1" ? { mx: 0, mz: 1, yaw: 0, sneak: false } : null));
    const walk = Math.abs(a.P("s1").z - 16);
    const b = make(); place(b.P("s1"), -6, 0, 16);
    b.run(1, (id) => (id === "s1" ? { mx: 0, mz: 1, yaw: 0, sneak: true } : null));
    const sneak = Math.abs(b.P("s1").z - 16);
    expect(sneak / walk).toBeCloseTo(0.5, 1);
    expect((a.log.h1 ?? []).filter((x) => x.t === "noise").length).toBeGreaterThan(0);
    expect((b.log.h1 ?? []).filter((x) => x.t === "noise").length).toBe(0);
    expect((b.log.h1 ?? []).filter((x) => x.t === "sound" && (x as any).kind.startsWith("step")).length).toBe(0);
  });
  it("gürültü işaretleri yalnızca avcıya gider ve ömrü 2-3 sn", () => {
    const a = make(); place(a.P("s1"), -6, 0, 16);
    a.run(3, (id) => (id === "s1" ? { mx: 0, mz: 1, yaw: 0, sneak: false } : null));
    for (const id of ["s1", "s2", "s3"]) expect((a.log[id] ?? []).some((x) => x.t === "noise")).toBe(false);
    const n = (a.log.h1 ?? []).filter((x) => x.t === "noise") as any[];
    expect(n.length).toBeGreaterThan(0);
    n.forEach((x) => { expect(x.ttl).toBeGreaterThanOrEqual(2); expect(x.ttl).toBeLessThanOrEqual(3); });
  });
  it("avcı, baş başlangıç süresince hareket edemez ve saldıramaz", () => {
    const a = make(); const h = a.P("h1"); const x0 = h.x, z0 = h.z;
    a.run(10, (id) => (id === "h1" ? { mx: 0, mz: 1, yaw: 0, sneak: false } : null));
    expect(h.x).toBe(x0); expect(h.z).toBe(z0);
    a.run(7, (id) => (id === "h1" ? { mx: 0, mz: 1, yaw: 0, sneak: false } : null));
    expect(Math.hypot(h.x - x0, h.z - z0)).toBeGreaterThan(0.5);
  });
});

describe("yakalama, can ve yeniden doğma", () => {
  it("yakalanma 1 can alır, tam 15 sn sonra korumalı yeniden doğar", () => {
    const a = make(); a.run(15.1);
    place(a.P("s1"), -6, 0, 16); place(a.P("h1"), -6, 0, 17.2); a.P("h1").yaw = 0;
    a.m.attack("h1");
    const s = a.P("s1");
    expect(s.lives).toBe(2); expect(s.state).toBe("respawning");
    a.run(14.8); expect(s.state).toBe("respawning");
    a.run(0.4); expect(s.state).toBe("alive");
    expect(a.m.now).toBeLessThan(31);
    expect(s.protectUntil).toBeGreaterThan(a.m.now);
    // koruma altında yakalanamaz
    place(s, -6, 0, 16); place(a.P("h1"), -6, 0, 17.2); a.P("h1").atkAt = 0;
    a.m.attack("h1"); expect(s.lives).toBe(2);
  });
  it("son can: elenir, eşyalar erişilebilir yere düşer", () => {
    const a = make("classic", 1); a.run(15.1);
    const s = a.P("s1"); place(s, -6, 0, 16); s.inv = ["frontKey", "carKey"];
    place(a.P("h1"), -6, 0, 17.2); a.P("h1").yaw = 0;
    a.m.attack("h1");
    expect(s.state).toBe("eliminated");
    expect(s.inv).toHaveLength(0);
    const dropped = (a.m as any).items.filter((i: any) => i.id.startsWith("d"));
    expect(dropped).toHaveLength(2);
    for (const d of dropped) expect(Math.hypot(d.x + 6, d.z - 16)).toBeLessThan(3.5);
  });
  it("saklanan oyuncu yakalanamaz, avcı dolabı açınca yakalanır", () => {
    const a = make(); a.run(15.1);
    const s = a.P("s1"); const spot = { id: "h1", x: 9.3, y: 3.4, z: 0.5 };
    (a.m as any).hideOcc.set(spot.id, "s1"); s.hidden = spot.id; place(s, spot.x, spot.y, spot.z);
    const h = a.P("h1"); place(h, 9.3, 3.4, 1.4); h.yaw = Math.PI;
    a.m.attack("h1"); expect(s.lives).toBe(3);
  });
});

describe("tuzaklar", () => {
  it("ortak 20 sn bekleme, en çok 3 aktif tuzak, 60 sn sonra kaybolur", () => {
    const a = make("double"); a.run(15.1);
    const m = a.m as any;
    const h1 = a.P("h1"), h2 = a.P("h2");
    place(h1, 28, 0, 11); h1.yaw = Math.PI / 2; // batıya bak
    place(h2, 23, 0, 11); h2.yaw = Math.PI / 2;
    a.m.placeTrap("h1"); expect(m.traps).toHaveLength(1);
    a.m.placeTrap("h2"); expect(m.traps).toHaveLength(1); // ortak bekleme: ikinci avcı da yerleştiremez
    a.run(20.1);
    a.m.placeTrap("h2"); expect(m.traps).toHaveLength(2);
    a.m.placeTrap("h1"); expect(m.traps).toHaveLength(2); // yine bekleme
    a.run(20.1);
    place(h1, 18, 0, 11); a.m.placeTrap("h1"); expect(m.traps).toHaveLength(3);
    expect(m.trapPool.active).toBe(3);
    a.run(20.5); // ilk tuzak 60 sn'yi doldurdu
    expect(m.traps.length).toBe(2);
  });
  it("tuzak yavaşlatır (5 sn, katlanmaz) ve tüketilir", () => {
    const a = make(); a.run(15.1);
    const h = a.P("h1"); place(h, 28, 0, 11); h.yaw = Math.PI / 2;
    a.m.placeTrap("h1");
    const t = (a.m as any).traps[0];
    const s = a.P("s1"); place(s, t.x, 0, t.z);
    a.run(0.1);
    expect((a.m as any).traps).toHaveLength(0);
    expect(s.slowUntil - a.m.now).toBeGreaterThan(4.5);
    expect((a.m as any).speedMul(s)).toBe(0.5);
    a.run(5); expect((a.m as any).speedMul(s)).toBe(1);
  });
  it("survivor tuzak kuramaz", () => {
    const a = make(); a.run(15.1);
    place(a.P("s1"), 28, 0, 11); a.m.placeTrap("s1");
    expect((a.m as any).traps).toHaveLength(0);
  });
});

describe("bonus eşyalar", () => {
  it("dondurma 2 sn, bağışıklıkta ikinci kullanım reddedilir, flaş 5 sn", () => {
    const a = make(); a.run(15.1);
    const s = a.P("s1"), h = a.P("h1");
    place(s, -6, 0, 16); s.yaw = 0; place(h, -6, 0, 10); s.bonus = "freeze";
    a.m.useBonus("s1");
    expect(h.frozenUntil - a.m.now).toBeCloseTo(2, 1); expect(s.bonus).toBeNull();
    a.run(2.1); s.bonus = "flash"; a.m.useBonus("s1");
    expect(h.blindUntil).toBe(0); expect(s.bonus).toBe("flash"); // bağışık
    a.run(8.1); a.m.useBonus("s1");
    expect(h.blindUntil - a.m.now).toBeGreaterThan(4.5);
  });
  it("menzil dışı/görüş hattı yoksa kullanılmaz", () => {
    const a = make(); a.run(15.1);
    const s = a.P("s1"), h = a.P("h1");
    place(s, 3, 0, 2); s.yaw = -Math.PI / 2; place(h, 18, 0, 2); s.bonus = "freeze";
    a.m.useBonus("s1"); expect(s.bonus).toBe("freeze");
  });
});

describe("kaçış ve kazanma", () => {
  it("ön kapı zinciri + anahtar ile kaçış, 3v1'de 2 kaçış hayatta kalanları kazandırır", () => {
    const a = make(); a.run(15.1);
    const m = a.m as any;
    const s1 = a.P("s1"), s2 = a.P("s2");
    s1.inv = ["boltCutters", "frontKey"]; place(s1, 15, 0, 20.5); s1.yaw = Math.PI;
    a.m.interact("s1"); a.run(3.1); expect(m.exits.chained).toBe(false);
    a.m.interact("s1"); a.run(2.6); expect(m.exits.frontOpen).toBe(true);
    place(s1, 15, 0, 23.5); a.run(0.1); expect(s1.state).toBe("escaped");
    expect(a.m.finished).toBe(false);
    place(s2, 15, 0, 23.5); a.run(0.1); expect(s2.state).toBe("escaped");
    a.run(3.5);
    expect(a.m.finished).toBe(true); expect(a.m.result?.winner).toBe("survivor");
  });
  it("araba: yakıt + anahtar + binme", () => {
    const a = make("double"); a.run(15.1);
    const m = a.m as any; const s1 = a.P("s1");
    s1.inv = ["fuelCan", "carKey"]; place(s1, 3.0, 0, 17.5); s1.yaw = -Math.PI / 2; // +x yönüne bak
    a.m.interact("s1"); a.run(3.1); expect(m.exits.fueled).toBe(true);
    a.m.interact("s1"); a.run(2.6); expect(m.exits.carStarted).toBe(true);
    a.m.interact("s1"); expect(s1.inCar).toBe(true);
    a.run(4.2); expect(m.exits.carGone).toBe(true); expect(s1.state).toBe("escaped");
    a.run(3.5); expect(a.m.result?.winner).toBe("survivor");
  });
  it("süre dolunca avcılar kazanır", () => {
    const a = make(); a.run(484);
    expect(a.m.finished).toBe(true); expect(a.m.result?.winner).toBe("hunter");
  });
  it("hayatta kalan geçitleri kullanır, avcı kullanamaz", () => {
    const a = make(); a.run(15.1);
    const s = a.P("s1"), h = a.P("h1");
    place(s, 1.0, 0, 10.8); s.yaw = 0; a.m.interact("s1"); a.run(2.4);
    expect(s.y).toBeLessThan(-3); expect(s.z).toBeLessThan(9);
    place(h, 1.0, 0, 10.8); h.yaw = 0; a.m.interact("h1"); a.run(2.4);
    expect(h.y).toBe(0);
  });
});
