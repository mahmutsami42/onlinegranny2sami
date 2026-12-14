// Saf oyun kuralları — birim testleri bu dosyayı hedefler.
import {
  BLIND_SECONDS, CONTROL_IMMUNITY_SECONDS, FREEZE_SECONDS, TRAP_COOLDOWN, TRAP_EXCLUSION, TRAP_MAX_ACTIVE, NOISE_MAX_TTL, NOISE_MIN_TTL,
} from "./constants";
import { EXIT_POINTS, ITEM_SPAWNS, PASSAGES, SURFACES, SURVIVOR_SPAWNS, BONUS_SPAWNS, groundHeight, type SpawnPoint } from "./map";
import { blockedAt } from "./movement";
import type { BonusItem, HunterSelect, Mode, ObjectiveItem, Role } from "./protocol";

export type Rng = () => number;
export function createRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export const hunterCount = (mode: Mode) => (mode === "double" ? 2 : 1);
export const escapeRequirement = (mode: Mode) => (mode === "double" ? 1 : 2);

export interface HunterPickInput {
  mode: Mode; select: HunterSelect; playerIds: string[]; volunteers: string[]; hostPick: string[];
  isPrivate: boolean; lastHunters: string[]; rng: Rng;
}
/** Rol seçimi: rastgele (tekrarı azaltır), gönüllü (eksikleri rastgele doldurur), ev sahibi (sadece özel oda). */
export function pickHunters(inp: HunterPickInput): string[] {
  const n = hunterCount(inp.mode);
  const chosen: string[] = [];
  const fill = (pool: string[]) => {
    const fresh = pool.filter((id) => !chosen.includes(id) && !inp.lastHunters.includes(id));
    const stale = pool.filter((id) => !chosen.includes(id) && inp.lastHunters.includes(id));
    for (const id of [...shuffle(fresh, inp.rng), ...shuffle(stale, inp.rng)]) { if (chosen.length < n) chosen.push(id); }
  };
  if (inp.select === "host" && inp.isPrivate) {
    for (const id of inp.hostPick) if (inp.playerIds.includes(id) && !chosen.includes(id) && chosen.length < n) chosen.push(id);
  } else if (inp.select === "volunteer") {
    const vols = inp.volunteers.filter((id) => inp.playerIds.includes(id));
    for (const id of shuffle(vols, inp.rng)) if (chosen.length < n) chosen.push(id);
  }
  if (chosen.length < n) fill(inp.playerIds);
  return chosen;
}

export interface OutcomeInput { mode: Mode; escaped: number; active: number; timeUp: boolean }
/** Kazanan takım. null = maç sürüyor. */
export function evaluateOutcome(i: OutcomeInput): { winner: Role; reason: string } | null {
  const need = escapeRequirement(i.mode);
  if (i.escaped >= need) return { winner: "survivor", reason: "escaped" };
  if (i.active <= 0) return { winner: "hunter", reason: "eliminated" };
  if (i.timeUp) return { winner: "hunter", reason: "time" };
  return null;
}

export interface ControlState { immuneUntil: number; frozenUntil: number; blindUntil: number }
export function canApplyControl(s: ControlState, now: number) {
  return now >= s.immuneUntil && now >= s.frozenUntil && now >= s.blindUntil;
}
/** Dondurma/körleştirme uygular; etki bittikten sonra 8 sn bağışıklık verir. */
export function applyControl(s: ControlState, kind: "freeze" | "flash", now: number): boolean {
  if (!canApplyControl(s, now)) return false;
  const dur = kind === "freeze" ? FREEZE_SECONDS : BLIND_SECONDS;
  if (kind === "freeze") s.frozenUntil = now + dur; else s.blindUntil = now + dur;
  s.immuneUntil = now + dur + CONTROL_IMMUNITY_SECONDS;
  return true;
}

export interface TrapPool { lastPlacedAt: number; active: number }
export function trapPlacementStatus(p: TrapPool, now: number): "ok" | "cooldown" | "limit" {
  if (p.active >= TRAP_MAX_ACTIVE) return "limit";
  if (now - p.lastPlacedAt < TRAP_COOLDOWN) return "cooldown";
  return "ok";
}
export function trapCooldownLeft(p: TrapPool, now: number) { return Math.max(0, TRAP_COOLDOWN - (now - p.lastPlacedAt)); }

/** Tuzak yerleştirme noktası geçerli mi (çıkış, doğma, geçit ağzı, merdiven, duvar). */
export function validateTrapSpot(x: number, y: number, z: number): { ok: boolean; reason?: string; y: number } {
  const h = groundHeight(x, z, y, 0.4);
  if (h === null || Math.abs(h - y) > 0.4) return { ok: false, reason: "floor", y };
  if (blockedAt(x, z, h, [], 0.4)) return { ok: false, reason: "blocked", y: h };
  for (const s of SURFACES) if (s.ramp && x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) return { ok: false, reason: "stairs", y: h };
  for (const s of SURVIVOR_SPAWNS) if (Math.abs(s.y - h) < 2 && Math.hypot(s.x - x, s.z - z) < TRAP_EXCLUSION) return { ok: false, reason: "spawn", y: h };
  for (const e of EXIT_POINTS) if (Math.abs(e.y - h) < 2 && Math.hypot(e.x - x, e.z - z) < TRAP_EXCLUSION + 0.5) return { ok: false, reason: "exit", y: h };
  for (const p of PASSAGES) for (const m of [p.a, p.b]) if (Math.abs(m.y - h) < 2 && Math.hypot(m.x - x, m.z - z) < TRAP_EXCLUSION) return { ok: false, reason: "passage", y: h };
  return { ok: true, y: h };
}

export function noiseTtl(loud: number) { return Math.min(NOISE_MAX_TTL, NOISE_MIN_TTL + loud * (NOISE_MAX_TTL - NOISE_MIN_TTL)); }

const OBJ: ObjectiveItem[] = ["frontKey", "boltCutters", "carKey", "fuelCan"];
/** Zorunlu eşyaları rastgele ama çözülebilir noktalara dağıtır (bölge başına en fazla 2). */
export function placeObjectives(rng: Rng): Record<ObjectiveItem, SpawnPoint> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const pts = shuffle(ITEM_SPAWNS, rng).slice(0, 4);
    const zones: Record<string, number> = {};
    for (const p of pts) zones[p.zone] = (zones[p.zone] ?? 0) + 1;
    if (Object.values(zones).some((c) => c > 2)) continue;
    // Ön kapı ve araba setleri farklı bölgelerde olsun
    const out = {} as Record<ObjectiveItem, SpawnPoint>;
    OBJ.forEach((o, i) => { out[o] = pts[i]; });
    return out;
  }
  const pts = shuffle(ITEM_SPAWNS, rng).slice(0, 4);
  const out = {} as Record<ObjectiveItem, SpawnPoint>;
  OBJ.forEach((o, i) => { out[o] = pts[i]; });
  return out;
}
export function placeBonuses(rng: Rng, used: string[]): { point: SpawnPoint; type: BonusItem }[] {
  const pts = shuffle(BONUS_SPAWNS.filter((b) => !used.includes(b.id)), rng).slice(0, 6);
  return pts.map((point, i) => ({ point, type: (i % 2 === 0 ? "freeze" : "flash") as BonusItem }));
}
