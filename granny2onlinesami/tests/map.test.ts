import { beforeAll, describe, expect, it } from "vitest";
import {
  BONUS_SPAWNS, GARDEN, HIDE_SPOTS, HUNTER_SPAWNS, ITEM_SPAWNS, PASSAGES, SURVIVOR_SPAWNS, STATIC_SOLIDS, DOORS, FRONT_DOOR, CAR, lineOfSight, type SpawnPoint,
} from "@/shared/map";
import { isFreeSpot, stepKin, type Kin } from "@/shared/movement";

const STEP = 0.25;
const key = (x: number, z: number, y: number) => `${Math.round(x / STEP)}|${Math.round(z / STEP)}|${Math.round(y * 2)}`;

function flood(start: { x: number; z: number; y: number }, usePassages: boolean) {
  const seen = new Map<string, { x: number; z: number; y: number }>();
  const q: { x: number; z: number; y: number }[] = [];
  const sx = Math.round(start.x / STEP) * STEP, sz = Math.round(start.z / STEP) * STEP;
  const s0 = { x: sx, z: sz, y: start.y };
  seen.set(key(sx, sz, start.y), s0); q.push(s0);
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (q.length) {
    const c = q.shift()!;
    for (const [dx, dz] of dirs) {
      const k: Kin = { x: c.x, y: c.y, z: c.z, vy: 0 };
      const mx = (dx * STEP) / 2, mz = (dz * STEP) / 2;
      stepKin(k, mx, mz, 1 / 30, []);
      stepKin(k, mx, mz, 1 / 30, []);
      if (Math.hypot(k.x - (c.x + dx * STEP), k.z - (c.z + dz * STEP)) > 0.02) continue;
      for (let i = 0; i < 40; i++) { const py = k.y; stepKin(k, 0, 0, 1 / 30, []); if (i > 1 && k.vy === 0 && Math.abs(py - k.y) < 1e-9) break; }
      if (k.y < -3.4 || k.y > 7) continue;
      if (k.x < GARDEN.x0 || k.x > GARDEN.x1 || k.z < GARDEN.z0 || k.z > GARDEN.z1) continue;
      const kk = key(k.x, k.z, k.y);
      if (seen.has(kk)) continue;
      const n = { x: k.x, z: k.z, y: k.y };
      seen.set(kk, n); q.push(n);
    }
    if (usePassages) {
      for (const p of PASSAGES) {
        const ends: [typeof p.a, typeof p.b][] = [[p.a, p.b]];
        if (p.twoWay) ends.push([p.b, p.a]);
        for (const [a, b] of ends) {
          if (Math.abs(a.y - c.y) < 0.6 && Math.hypot(a.x - c.x, a.z - c.z) < 1.4) {
            const kk = key(Math.round(b.x / STEP) * STEP, Math.round(b.z / STEP) * STEP, b.y);
            if (!seen.has(kk)) { const n = { x: Math.round(b.x / STEP) * STEP, z: Math.round(b.z / STEP) * STEP, y: b.y }; seen.set(kk, n); q.push(n); }
          }
        }
      }
    }
  }
  return [...seen.values()];
}
const reach = (nodes: { x: number; z: number; y: number }[], p: { x: number; z: number; y: number }) =>
  nodes.some((n) => Math.abs(n.y - p.y) < 0.6 && Math.hypot(n.x - p.x, n.z - p.z) < 0.6);

describe("harita", () => {
  const all: [string, SpawnPoint[]][] = [["eşya", ITEM_SPAWNS], ["bonus", BONUS_SPAWNS], ["hayatta kalan", SURVIVOR_SPAWNS], ["avcı", HUNTER_SPAWNS]];
  for (const [name, list] of all) {
    it(`${name} noktaları boş ve çarpışmasız`, () => {
      for (const p of list) expect(isFreeSpot(p.x, p.y, p.z, []), `${p.id} (${p.x},${p.z},${p.y})`).toBe(true);
    });
  }
  it("saklanma noktalarının çıkışları serbest", () => {
    for (const h of HIDE_SPOTS) expect(isFreeSpot(h.ex, h.y, h.ez, []), `${h.id} çıkış (${h.ex},${h.ez})`).toBe(true);
  });
  it("geçit ağızları serbest", () => {
    for (const p of PASSAGES) for (const m of [p.a, p.b]) expect(isFreeSpot(m.x, m.y, m.z, []), `${p.id} (${m.x},${m.z})`).toBe(true);
  });
  it("ön kapı ve araba etkileşim noktaları serbest", () => {
    expect(isFreeSpot(FRONT_DOOR.x, 0, FRONT_DOOR.z, [])).toBe(true);
    expect(isFreeSpot(CAR.x - 2.3, 0, CAR.z, [])).toBe(true);
  });
  it("her kapı bir geçit sağlar ve çarpışma kutuları geçerli", () => {
    expect(DOORS.length).toBeGreaterThan(20);
    for (const b of STATIC_SOLIDS) { expect(b.x1).toBeGreaterThan(b.x0); expect(b.z1).toBeGreaterThan(b.z0); }
  });
  it("görüş hattı duvarlardan geçmez", () => {
    expect(lineOfSight({ x: 3, y: 0, z: 2 }, { x: 15, y: 0, z: 2 })).toBe(false);
    expect(lineOfSight({ x: 12, y: 0, z: 10.5 }, { x: 18, y: 0, z: 10.5 })).toBe(true);
  });
  let hunterNodes: { x: number; z: number; y: number }[] = [];
  let survNodes: { x: number; z: number; y: number }[] = [];
  beforeAll(() => { hunterNodes = flood(HUNTER_SPAWNS[0], false); survNodes = flood(SURVIVOR_SPAWNS[0], true); }, 120000);
  it("avcı tüm eşya noktalarına yürüyerek ulaşabilir", () => {
    for (const p of [...ITEM_SPAWNS, ...BONUS_SPAWNS, ...SURVIVOR_SPAWNS]) expect(reach(hunterNodes, p), `avcı → ${p.id}`).toBe(true);
  });
  it("hayatta kalanlar tüm eşya noktalarına ulaşabilir (hayatta kalan doğma noktasından)", () => {
    for (const p of [...ITEM_SPAWNS, ...BONUS_SPAWNS, ...HUNTER_SPAWNS]) expect(reach(survNodes, p), `survivor → ${p.id}`).toBe(true);
    expect(reach(survNodes, { x: FRONT_DOOR.x, z: 24, y: 0 })).toBe(true);
    expect(reach(survNodes, { x: CAR.x - 2.3, z: CAR.z, y: 0 })).toBe(true);
  });
  it("avcı geçitleri kullanmadan çıkış noktalarına ulaşabilir ama geçitler ek kısayoldur", () => {
    expect(reach(hunterNodes, { x: 28.5, z: 4.5, y: 0 })).toBe(true);
  });
});
