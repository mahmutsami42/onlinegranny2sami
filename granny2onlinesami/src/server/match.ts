// Otoriter maç simülasyonu. Sunucu; konum, envanter, yakalama, can, tuzak, etki ve kazanma koşullarının tek sahibidir.
import {
  ATTACK_COOLDOWN, BONUS_RANGE, CAR_CAPACITY, CAR_ESCAPE_SECONDS, CAR_START_SECONDS, CATCH_RANGE, CHAIN_CUT_SECONDS, EYE_HEIGHT, FOOTSTEP_MARK_INTERVAL,
  HEAD_START_SECONDS, HIDE_ENTER_SECONDS, HIDE_EXIT_SECONDS, HUNTER_SPEED, MATCH_SECONDS, PASSAGE_TRAVEL_SECONDS, PING_LIFETIME, REFUEL_SECONDS,
  RESPAWN_PROTECT_SECONDS, RESPAWN_SECONDS, SNEAK_FACTOR, SNAPSHOT_EVERY, SURVIVOR_SPEED, TICK_DT, TRAP_DISARM_SECONDS, TRAP_LIFETIME, TRAP_SLOW_FACTOR,
  TRAP_SLOW_SECONDS, TRAP_TRIGGER_RADIUS, UNLOCK_SECONDS, VISION_RANGE,
} from "../shared/constants";
import {
  CAR, DOORS, DOOR_BOXES, FRONT_DOOR, FRONT_EXIT_ZONE, HIDE_SPOTS, HUNTER_SPAWNS, PASSAGES, SURVIVOR_SPAWNS, floorOf, isCreaky, levelOfY, lineOfSight,
  surfaceMatAt, type Box, groundHeight,
} from "../shared/map";
import { applyCmd, blockedAt, isFreeSpot } from "../shared/movement";
import type {
  AnimState, BonusItem, Cmd, ExitState, ItemState, ItemType, Mode, ObjectiveItem, PingKind, PlayerView, Results, Role, RoomSettings, ServerMsg,
  Snapshot, SoundKind, TrapState, YouState,
} from "../shared/protocol";
import {
  applyControl, canApplyControl, createRng, escapeRequirement, evaluateOutcome, noiseTtl, placeBonuses, placeObjectives, shuffle,
  trapCooldownLeft, trapPlacementStatus, validateTrapSpot, type Rng, type TrapPool,
} from "../shared/rules";

export type Emit = (id: string, msg: ServerMsg) => void;
export interface MatchPlayerInit { id: string; name: string; role: Role; isDummy: boolean }
export interface MatchOpts { players: MatchPlayerInit[]; settings: RoomSettings; seed: number; emit: Emit }

interface Act { kind: string; id: string; t0: number; dur: number; lock: boolean; x: number; z: number; to?: string }
interface PState {
  id: string; name: string; role: Role; isDummy: boolean; connected: boolean; idx: number;
  x: number; y: number; z: number; vy: number; yaw: number; pitch: number; sneak: boolean;
  cmds: Cmd[]; budget: number; lastSeq: number;
  lives: number; state: "alive" | "respawning" | "eliminated" | "escaped"; respawnAt: number; protectUntil: number; escapedAt: number;
  inv: ObjectiveItem[]; bonus: BonusItem | null;
  hidden: string | null; inCar: boolean; action: Act | null;
  slowUntil: number; frozenUntil: number; blindUntil: number; immuneUntil: number; atkAt: number;
  fx: { name: AnimState; until: number } | null;
  moving: boolean; speedNow: number; stepAcc: number; markAt: number; catches: number; spectate: string | null; lastPingAt: number;
}
interface Item { id: string; type: ItemType; x: number; y: number; z: number }
interface Trap { id: string; x: number; y: number; z: number; expiresAt: number }

const STEP_KINDS = new Set<SoundKind>(["step_wood", "step_tile", "step_concrete", "step_carpet", "step_grass", "step_gravel", "step_soil", "step_glass", "creak"]);
const r2 = (n: number) => Math.round(n * 100) / 100;
const MAT_LOUD: Record<string, number> = { wood: 0.45, tile: 0.45, concrete: 0.4, carpet: 0.2, grass: 0.3, gravel: 0.72, soil: 0.42, glass: 1 };

export class Match {
  now = 0;
  tickN = 0;
  finished = false;
  result: Results | null = null;
  players = new Map<string, PState>();
  doorState = new Map<string, { open: boolean; locked: boolean }>();
  items: Item[] = [];
  traps: Trap[] = [];
  exits: ExitState = { chained: true, locked: true, frontOpen: false, fueled: false, carStarted: false, carPassengers: 0, carGone: false };
  hideOcc = new Map<string, string>();
  trapPool: TrapPool = { lastPlacedAt: -999, active: 0 };
  dyn: Box[] = [];
  mode: Mode;
  settings: RoomSettings;
  rng: Rng;
  consumed: Record<ObjectiveItem, boolean> = { frontKey: false, boltCutters: false, carKey: false, fuelCan: false };
  private nid = 0;
  private emit: Emit;
  private carDepartAt: number | null = null;
  private engineAt = 0;
  private pending: { winner: Role; reason: string; at: number } | null = null;

  constructor(o: MatchOpts) {
    this.emit = o.emit;
    this.settings = o.settings;
    this.mode = o.settings.mode;
    this.rng = createRng(o.seed);
    for (const d of DOORS) this.doorState.set(d.id, { open: false, locked: d.kind === "front" });
    this.rebuildDyn();
    const outs = shuffle(SURVIVOR_SPAWNS.filter((s) => s.zone === "out"), this.rng);
    let si = 0, hi = 0, idx = 0;
    for (const pi of o.players) {
      const sp = pi.role === "hunter" ? HUNTER_SPAWNS[hi++ % HUNTER_SPAWNS.length] : outs[si++ % outs.length];
      this.players.set(pi.id, {
        id: pi.id, name: pi.name, role: pi.role, isDummy: pi.isDummy, connected: true, idx: idx++,
        x: sp.x, y: sp.y, z: sp.z, vy: 0, yaw: pi.role === "hunter" ? Math.PI : 0, pitch: 0, sneak: false, cmds: [], budget: 3, lastSeq: 0,
        lives: o.settings.lives, state: "alive", respawnAt: 0, protectUntil: 0, escapedAt: 0, inv: [], bonus: null, hidden: null, inCar: false, action: null,
        slowUntil: 0, frozenUntil: 0, blindUntil: 0, immuneUntil: 0, atkAt: 0, fx: null, moving: false, speedNow: 0, stepAcc: 0, markAt: 0,
        catches: 0, spectate: null, lastPingAt: -9,
      });
    }
    const place = placeObjectives(this.rng);
    for (const [type, p] of Object.entries(place)) this.items.push({ id: `o${++this.nid}`, type: type as ObjectiveItem, x: p.x, y: p.y, z: p.z });
    const used = Object.values(place).map((p) => p.id);
    for (const b of placeBonuses(this.rng, used)) this.items.push({ id: `b${++this.nid}`, type: b.type, x: b.point.x, y: b.point.y, z: b.point.z });
  }

  // ---------- yardımcılar ----------
  private survivors() { return [...this.players.values()].filter((p) => p.role === "survivor"); }
  private hunters() { return [...this.players.values()].filter((p) => p.role === "hunter"); }
  get headStartLeft() { return Math.max(0, HEAD_START_SECONDS - this.now); }
  private rebuildDyn() {
    this.dyn = [];
    for (const d of DOORS) {
      const st = this.doorState.get(d.id)!;
      if (!st.open) this.dyn.push(DOOR_BOXES[d.id]);
    }
  }
  private toast(p: PState, message: string, tone: "info" | "warn" | "good" | "bad" = "info") {
    if (!p.isDummy) this.emit(p.id, { t: "toast", message, tone });
  }
  private fxTo(p: PState, kind: "hit" | "frozen" | "blind" | "caught" | "trap" | "respawn" | "escaped" | "eliminated", dur?: number) {
    if (!p.isDummy) this.emit(p.id, { t: "fx", kind, dur });
  }
  private setFx(p: PState, name: AnimState, dur: number) { p.fx = { name, until: this.now + dur }; }
  setConnected(id: string, c: boolean) { const p = this.players.get(id); if (p) p.connected = c; }

  private forward(p: PState) { return { x: -Math.sin(p.yaw), z: -Math.cos(p.yaw) }; }
  private canMove(p: PState) {
    if (p.state !== "alive" || p.hidden || p.inCar) return false;
    if (p.action?.lock) return false;
    if (this.now < p.frozenUntil) return false;
    if (p.role === "hunter" && this.now < HEAD_START_SECONDS) return false;
    return true;
  }
  private canAct(p: PState) {
    if (p.state !== "alive" || p.inCar) return false;
    if (this.now < p.frozenUntil) return false;
    if (p.role === "hunter" && this.now < HEAD_START_SECONDS) return false;
    return true;
  }
  private speedMul(p: PState) { return this.now < p.slowUntil ? TRAP_SLOW_FACTOR : 1; }

  // ---------- ses ve gürültü ----------
  sound(kind: SoundKind, x: number, y: number, z: number, loud: number, src?: PState, mark = true, jitter = 0.4) {
    const range = 8 + loud * 34;
    for (const q of this.players.values()) {
      if (q.isDummy) continue;
      if (src && q.id === src.id && STEP_KINDS.has(kind)) continue;
      const d = Math.hypot(q.x - x, q.y - y, q.z - z);
      if (d > range) continue;
      this.emit(q.id, { t: "sound", kind, x: r2(x), y: r2(y), z: r2(z), loud, self: !!src && src.id === q.id });
    }
    if (src && src.role === "survivor" && mark) this.markNoise(x, y, z, loud, jitter);
  }
  private markNoise(x: number, y: number, z: number, loud: number, jitter: number) {
    for (const h of this.hunters()) {
      if (h.isDummy) continue;
      const jx = (this.rng() - 0.5) * 2 * jitter, jz = (this.rng() - 0.5) * 2 * jitter;
      this.emit(h.id, { t: "noise", id: `n${++this.nid}`, x: r2(x + jx), y: r2(y), z: r2(z + jz), floor: floorOf(x, y, z), loud, ttl: noiseTtl(loud) });
    }
  }

  // ---------- istemci komutları ----------
  onCmds(id: string, cmds: Cmd[]) {
    const p = this.players.get(id);
    if (!p || !Array.isArray(cmds)) return;
    for (const c of cmds) {
      if (!c || !Number.isFinite(c.seq) || !Number.isFinite(c.mx) || !Number.isFinite(c.mz) || !Number.isFinite(c.yaw)) continue;
      if (c.seq <= p.lastSeq && p.cmds.every((x) => x.seq !== c.seq)) { /* eski komut */ }
      p.cmds.push({ seq: c.seq, mx: c.mx, mz: c.mz, yaw: c.yaw, pitch: Number.isFinite(c.pitch) ? c.pitch : 0, sneak: !!c.sneak });
    }
    if (p.cmds.length > 40) p.cmds.splice(0, p.cmds.length - 20);
  }

  private processCmds(p: PState) {
    p.budget = Math.min(p.budget + 1, 6);
    p.moving = false;
    let moved = 0;
    while (p.cmds.length && p.budget >= 1) {
      const c = p.cmds.shift()!;
      p.budget -= 1;
      if (c.seq <= p.lastSeq) continue;
      p.lastSeq = c.seq;
      p.yaw = c.yaw;
      p.pitch = Math.max(-1.5, Math.min(1.5, c.pitch));
      p.sneak = c.sneak;
      if (!this.canMove(p)) continue;
      const base = p.role === "hunter" ? HUNTER_SPEED : SURVIVOR_SPEED;
      const speed = base * (c.sneak ? SNEAK_FACTOR : 1) * this.speedMul(p);
      const ox = p.x, oz = p.z;
      const k = { x: p.x, y: p.y, z: p.z, vy: p.vy };
      applyCmd(k, c, speed, this.dyn, TICK_DT);
      p.x = k.x; p.y = k.y; p.z = k.z; p.vy = k.vy;
      const d = Math.hypot(p.x - ox, p.z - oz);
      moved += d;
      if (d > 0.001 && (Math.abs(c.mx) > 0.01 || Math.abs(c.mz) > 0.01)) p.moving = true;
    }
    // Hareketsiz komut gelmese bile düşme/yerçekimi uygula
    if (p.cmds.length === 0 && moved === 0 && p.state === "alive" && !p.hidden && !p.inCar) {
      const k = { x: p.x, y: p.y, z: p.z, vy: p.vy };
      applyCmd(k, { mx: 0, mz: 0, yaw: p.yaw }, 0, this.dyn, TICK_DT);
      p.y = k.y; p.vy = k.vy;
    }
    p.speedNow = p.speedNow * 0.6 + (moved / TICK_DT) * 0.4;
    if (p.moving && p.action && !p.action.lock && Math.hypot(p.x - p.action.x, p.z - p.action.z) > 0.7) p.action = null;
    if (p.y < -8) this.teleportSafe(p);
    // adım sesi
    if (p.moving && !p.sneak && p.state === "alive") {
      p.stepAcc += moved;
      if (p.stepAcc >= 1.4) {
        p.stepAcc = 0;
        this.footstep(p);
      }
    } else if (!p.moving) p.stepAcc = Math.min(p.stepAcc, 1.0);
  }

  private footstep(p: PState) {
    const mat = surfaceMatAt(p.x, p.y, p.z);
    let kind: SoundKind = `step_${mat}` as SoundKind;
    let loud = MAT_LOUD[mat] ?? 0.4;
    if (mat === "wood" && isCreaky(p.x, p.y, p.z) && this.rng() < 0.28) { kind = "creak"; loud = 0.75; }
    const interval = mat === "glass" ? 0.5 : FOOTSTEP_MARK_INTERVAL;
    const mark = p.role === "survivor" && this.now >= p.markAt;
    if (mark) p.markAt = this.now + interval;
    this.sound(kind, p.x, p.y, p.z, loud, p, mark, 1.6);
  }

  // ---------- etkileşim ----------
  private doorCenter(d: (typeof DOORS)[number]) { return d.axis === "x" ? { x: d.c, z: d.p } : { x: d.p, z: d.c }; }

  private findTarget(p: PState): { kind: string; id: string; key: string; score: number } | null {
    const f = this.forward(p);
    let best: { kind: string; id: string; key: string; score: number } | null = null;
    const consider = (kind: string, id: string, key: string, x: number, y: number, z: number, range: number, pri: number, dyMax = 1.6) => {
      if (Math.abs(y - p.y) > dyMax) return;
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
      if (d > range) return;
      if (d > 0.9) { const dot = (dx * f.x + dz * f.z) / d; if (dot < 0.3) return; }
      const score = d + pri;
      if (!best || score < best.score) best = { kind, id, key, score };
    };
    if (p.hidden) return { kind: "hideOut", id: p.hidden, key: "prompt.hide.leave", score: 0 };
    if (p.role === "survivor") {
      for (const it of this.items) {
        const key = `prompt.pickup.${it.type}`;
        const isBonus = it.type === "freeze" || it.type === "flash";
        if (isBonus ? p.bonus : p.inv.length >= 2) { consider("itemFull", it.id, "prompt.invFull", it.x, it.y, it.z, 1.8, 0); continue; }
        consider("item", it.id, key, it.x, it.y, it.z, 1.8, 0, 1.5);
      }
      for (const t of this.traps) consider("trap", t.id, "prompt.trap.disarm", t.x, t.y, t.z, 1.7, 0.2, 1.2);
      // ön kapı
      let fk = "";
      if (this.exits.chained) fk = p.inv.includes("boltCutters") ? "prompt.front.cut" : "prompt.front.needCutters";
      else if (this.exits.locked) fk = p.inv.includes("frontKey") ? "prompt.front.unlock" : "prompt.front.needKey";
      if (fk) consider("front", "front", fk, 15, 0, 21.9, 2.6, 0, 1.5);
      // araba
      if (!this.exits.carGone) {
        let ck = "";
        if (!this.exits.fueled) ck = p.inv.includes("fuelCan") ? "prompt.car.fuel" : "prompt.car.needFuel";
        else if (!this.exits.carStarted) ck = p.inv.includes("carKey") ? "prompt.car.start" : "prompt.car.needKey";
        else if (this.exits.carPassengers < CAR_CAPACITY) ck = "prompt.car.enter";
        if (ck) consider("car", "car", ck, CAR.x, 0, CAR.z, CAR.reach, 0.1, 1.5);
      }
      for (const ps of PASSAGES) {
        consider("passage", ps.id + ":a", `prompt.passage.${ps.id}`, ps.a.x, ps.a.y, ps.a.z, 1.5, 0.1);
        if (ps.twoWay) consider("passage", ps.id + ":b", `prompt.passage.${ps.id}`, ps.b.x, ps.b.y, ps.b.z, 1.5, 0.1);
      }
    }
    for (const hs of HIDE_SPOTS) {
      if (p.role === "survivor") { if (!this.hideOcc.has(hs.id)) consider("hide", hs.id, "prompt.hide.enter", hs.x, hs.y, hs.z, 1.7, 0.3); }
      else consider("hide", hs.id, "prompt.hide.check", hs.x, hs.y, hs.z, 1.7, 0.3);
    }
    for (const d of DOORS) {
      if (d.kind !== "door") continue;
      const c = this.doorCenter(d);
      const st = this.doorState.get(d.id)!;
      consider("door", d.id, st.open ? "prompt.door.close" : "prompt.door.open", c.x, d.y, c.z, 1.9, 0.5);
    }
    return best;
  }

  private startAction(p: PState, kind: string, id: string, dur: number, lock: boolean, to?: string) {
    p.action = { kind, id, t0: this.now, dur, lock, x: p.x, z: p.z, to };
  }

  interact(id: string) {
    const p = this.players.get(id);
    if (!p || !this.canAct(p)) return;
    if (p.action) return;
    const t = this.findTarget(p);
    if (!t) return;
    switch (t.kind) {
      case "hideOut": this.startAction(p, "hideOut", t.id, HIDE_EXIT_SECONDS, true); this.setFx(p, "unhide", HIDE_EXIT_SECONDS); break;
      case "item": this.pickup(p, t.id); break;
      case "itemFull": this.toast(p, "toast.invFull", "warn"); break;
      case "trap": this.startAction(p, "disarm", t.id, TRAP_DISARM_SECONDS, false); break;
      case "front":
        if (t.key === "prompt.front.cut") this.startAction(p, "cut", "front", CHAIN_CUT_SECONDS, false);
        else if (t.key === "prompt.front.unlock") this.startAction(p, "unlock", "front", UNLOCK_SECONDS, false);
        else this.toast(p, t.key === "prompt.front.needCutters" ? "toast.needCutters" : "toast.needKey", "warn");
        break;
      case "car":
        if (t.key === "prompt.car.fuel") this.startAction(p, "fuel", "car", REFUEL_SECONDS, false);
        else if (t.key === "prompt.car.start") this.startAction(p, "start", "car", CAR_START_SECONDS, false);
        else if (t.key === "prompt.car.enter") this.boardCar(p);
        else this.toast(p, t.key === "prompt.car.needFuel" ? "toast.needFuel" : "toast.needCarKey", "warn");
        break;
      case "passage": {
        const [pid, side] = t.id.split(":");
        this.startAction(p, "travel", pid, PASSAGE_TRAVEL_SECONDS, true, side);
        const ps = PASSAGES.find((x) => x.id === pid)!;
        const from = side === "a" ? ps.a : ps.b;
        this.sound(pid === "chute" ? "chute" : pid === "shelf" ? "bookshelf" : "crawl", from.x, from.y, from.z, pid === "shelf" ? 0.5 : 0.3, p);
        break;
      }
      case "hide":
        if (p.role === "survivor") { this.startAction(p, "hideIn", t.id, HIDE_ENTER_SECONDS, true); this.setFx(p, "hide", HIDE_ENTER_SECONDS); }
        else this.hunterCheckSpot(p, t.id);
        break;
      case "door": this.toggleDoor(p, t.id); break;
    }
  }

  private hunterCheckSpot(h: PState, spotId: string) {
    if (this.now < h.atkAt) return;
    h.atkAt = this.now + 0.9;
    const hs = HIDE_SPOTS.find((s) => s.id === spotId)!;
    this.setFx(h, "interact", 0.7);
    this.sound("door", hs.x, hs.y, hs.z, 0.5, h);
    const occ = this.hideOcc.get(spotId);
    const s = occ ? this.players.get(occ) : undefined;
    if (s && s.state === "alive") { this.setFx(h, "catch", 0.6); this.catchSurvivor(h, s); }
    else this.toast(h, "toast.hideEmpty");
  }

  private pickup(p: PState, itemId: string) {
    const i = this.items.findIndex((x) => x.id === itemId);
    if (i < 0) return;
    const it = this.items[i];
    if (it.type === "freeze" || it.type === "flash") { if (p.bonus) return; p.bonus = it.type; }
    else { if (p.inv.length >= 2) return; p.inv.push(it.type); }
    this.items.splice(i, 1);
    this.setFx(p, "pickup", 0.6);
    this.sound("pickup", it.x, it.y, it.z, 0.25, p, true, 0.8);
  }

  private toggleDoor(p: PState, doorId: string) {
    const d = DOORS.find((x) => x.id === doorId)!;
    const st = this.doorState.get(doorId)!;
    const c = this.doorCenter(d);
    if (st.open) {
      for (const q of this.players.values()) if (q.state === "alive" && !q.inCar && Math.abs(q.y - d.y) < 1.6 && Math.hypot(q.x - c.x, q.z - c.z) < 0.85) { this.toast(p, "toast.doorBlocked", "warn"); return; }
    }
    st.open = !st.open;
    this.rebuildDyn();
    this.setFx(p, "interact", 0.7);
    this.sound(d.noisy ? "door_creak" : "door", c.x, d.y + 1, c.z, d.noisy ? 0.85 : 0.55, p, true, 0.5);
  }

  private boardCar(p: PState) {
    if (this.exits.carPassengers >= CAR_CAPACITY || this.exits.carGone) return;
    p.inCar = true;
    p.x = CAR.x; p.z = CAR.z; p.y = 0;
    this.exits.carPassengers++;
    if (this.carDepartAt === null) this.carDepartAt = this.now + CAR_ESCAPE_SECONDS;
    if (this.exits.carPassengers >= CAR_CAPACITY) this.carDepartAt = Math.min(this.carDepartAt, this.now + 1.5);
    this.sound("door", CAR.x, 1, CAR.z, 0.5, p);
  }

  cancel(id: string) {
    const p = this.players.get(id);
    if (p?.action && !p.action.lock) p.action = null;
  }

  private finishAction(p: PState, a: Act) {
    switch (a.kind) {
      case "cut":
        if (this.exits.chained && p.inv.includes("boltCutters")) {
          this.exits.chained = false; p.inv.splice(p.inv.indexOf("boltCutters"), 1); this.consumed.boltCutters = true;
          this.sound("chain", FRONT_DOOR.x, 1, 22, 1, p, true, 0.3);
          this.toast(p, "toast.chainCut", "good");
        }
        break;
      case "unlock":
        if (!this.exits.chained && this.exits.locked && p.inv.includes("frontKey")) {
          this.exits.locked = false; this.exits.frontOpen = true; p.inv.splice(p.inv.indexOf("frontKey"), 1); this.consumed.frontKey = true;
          this.doorState.get("front")!.open = true; this.doorState.get("front")!.locked = false; this.rebuildDyn();
          this.sound("unlock", FRONT_DOOR.x, 1, 22, 1, p, true, 0.3);
          this.toast(p, "toast.frontOpen", "good");
        }
        break;
      case "fuel":
        if (!this.exits.fueled && p.inv.includes("fuelCan")) {
          this.exits.fueled = true; p.inv.splice(p.inv.indexOf("fuelCan"), 1); this.consumed.fuelCan = true;
          this.sound("fuel", CAR.x, 1, CAR.z, 0.6, p);
          this.toast(p, "toast.fueled", "good");
        }
        break;
      case "start":
        if (this.exits.fueled && !this.exits.carStarted && p.inv.includes("carKey")) {
          this.exits.carStarted = true; p.inv.splice(p.inv.indexOf("carKey"), 1); this.consumed.carKey = true;
          const g = this.doorState.get("garage")!; g.open = true; this.rebuildDyn();
          this.engineAt = this.now + 2.5;
          this.sound("engine", CAR.x, 1, CAR.z, 1, p, true, 0.2);
          this.toast(p, "toast.carStarted", "good");
        }
        break;
      case "disarm": {
        const i = this.traps.findIndex((t) => t.id === a.id);
        if (i >= 0) {
          const t = this.traps[i];
          this.traps.splice(i, 1);
          this.trapPool.active = this.traps.length;
          this.sound("disarm", t.x, t.y, t.z, 0.6, p, true, 1.8);
          this.toast(p, "toast.disarmed", "good");
        }
        break;
      }
      case "hideIn": {
        const hs = HIDE_SPOTS.find((s) => s.id === a.id)!;
        if (this.hideOcc.has(hs.id)) { this.toast(p, "toast.hideTaken", "warn"); break; }
        this.hideOcc.set(hs.id, p.id);
        p.hidden = hs.id; p.x = hs.x; p.z = hs.z; p.y = hs.y;
        this.sound("hide", hs.x, hs.y + 1, hs.z, 0.3, p, true, 1.0);
        break;
      }
      case "hideOut": {
        const hs = HIDE_SPOTS.find((s) => s.id === a.id);
        if (hs) { this.hideOcc.delete(hs.id); p.x = hs.ex; p.z = hs.ez; p.y = hs.y; p.vy = 0; this.sound("hide", hs.x, hs.y + 1, hs.z, 0.3, p, true, 1.0); }
        p.hidden = null;
        break;
      }
      case "travel": {
        if (p.role !== "survivor") break;
        const ps = PASSAGES.find((x) => x.id === a.id);
        if (!ps) break;
        const dest = a.to === "a" ? ps.b : ps.a;
        if (a.to === "b" && !ps.twoWay) break;
        p.x = dest.x; p.y = dest.y; p.z = dest.z; p.vy = 0;
        this.sound(ps.id === "chute" ? "chute" : ps.id === "shelf" ? "bookshelf" : "crawl", dest.x, dest.y + 0.5, dest.z, ps.id === "chute" ? 1 : ps.id === "shelf" ? 0.5 : 0.3, p, true, 0.6);
        break;
      }
    }
  }

  drop(id: string) {
    const p = this.players.get(id);
    if (!p || p.state !== "alive" || p.hidden || p.inCar || p.action?.lock) return;
    const it = p.inv.shift();
    if (!it) { this.toast(p, "toast.nothingToDrop"); return; }
    this.dropItem(p, it, true);
  }
  private dropItem(p: PState, type: ItemType, loud: boolean) {
    const spot = this.safeSpotNear(p.x, p.y, p.z);
    const id = `d${++this.nid}`;
    this.items.push({ id, type, x: spot.x, y: spot.y, z: spot.z });
    if (loud) this.sound("drop", spot.x, spot.y, spot.z, 0.45, p, true, 0.8);
  }
  safeSpotNear(x: number, y: number, z: number) {
    for (const r of [0.0, 0.8, 1.3, 1.9, 2.6]) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + this.rng();
        const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
        if (isFreeSpot(px, y, pz, this.dyn, 0.25) && !this.items.some((it) => Math.hypot(it.x - px, it.z - pz) < 0.35 && Math.abs(it.y - y) < 1)) {
          const h = groundHeight(px, pz, y, 0.4) ?? y;
          return { x: px, y: h, z: pz };
        }
      }
    }
    return { x: x, y: y, z: z };
  }

  // ---------- saldırı / yakalama ----------
  attack(id: string) {
    const h = this.players.get(id);
    if (!h || h.role !== "hunter" || !this.canAct(h) || h.hidden || this.now < h.atkAt) return;
    h.atkAt = this.now + ATTACK_COOLDOWN;
    this.setFx(h, "catch", 0.7);
    this.sound("hit", h.x, h.y + 1, h.z, 0.35, h);
    const f = this.forward(h);
    let best: PState | null = null, bd = 99;
    for (const s of this.survivors()) {
      if (s.state !== "alive" || s.hidden || s.inCar || (s.action?.kind === "travel") || this.now < s.protectUntil) continue;
      const dx = s.x - h.x, dz = s.z - h.z, d = Math.hypot(dx, dz);
      if (d > CATCH_RANGE || Math.abs(s.y - h.y) > 1.2) continue;
      if (d > 0.5 && (dx * f.x + dz * f.z) / d < 0.55) continue;
      if (!lineOfSight({ x: h.x, y: h.y, z: h.z }, { x: s.x, y: s.y, z: s.z }, this.dyn)) continue;
      if (d < bd) { bd = d; best = s; }
    }
    if (best) this.catchSurvivor(h, best);
  }

  private catchSurvivor(h: PState, s: PState) {
    if (s.state !== "alive") return;
    h.catches++;
    s.lives -= 1;
    if (s.hidden) { this.hideOcc.delete(s.hidden); s.hidden = null; }
    s.action = null;
    for (const it of s.inv) this.dropItem(s, it, false);
    s.inv = [];
    s.bonus = null;
    this.sound("catch", s.x, s.y + 1, s.z, 1, s, false);
    this.setFx(s, "hit", 0.8);
    if (s.lives > 0) {
      s.state = "respawning"; s.respawnAt = this.now + RESPAWN_SECONDS;
      this.fxTo(s, "caught", RESPAWN_SECONDS);
    } else {
      s.state = "eliminated";
      this.fxTo(s, "eliminated");
      this.toast(s, "toast.eliminated", "bad");
      this.pickSpectate(s);
    }
    this.toast(h, "toast.caughtSomeone", "good");
  }

  private pickSpectate(p: PState, cycle = false) {
    const alive = this.survivors().filter((s) => s.id !== p.id && s.state === "alive" && !s.inCar);
    if (!alive.length) { p.spectate = null; return; }
    const i = alive.findIndex((s) => s.id === p.spectate);
    p.spectate = alive[(cycle ? i + 1 : Math.max(0, i)) % alive.length].id;
  }
  spectate(id: string) {
    const p = this.players.get(id);
    if (p && (p.state === "eliminated" || p.state === "escaped")) this.pickSpectate(p, true);
  }

  private teleportSafe(p: PState) {
    const hs = this.hunters();
    const cands = SURVIVOR_SPAWNS.filter((s) => s.lv === "G");
    const far = shuffle(cands, this.rng).filter((s) => hs.every((h) => Math.hypot(h.x - s.x, h.z - s.z) > 14 || Math.abs(h.y - s.y) > 2));
    const sp = far[0] ?? cands.sort((a, b) => Math.min(...hs.map((h) => Math.hypot(h.x - b.x, h.z - b.z))) - Math.min(...hs.map((h) => Math.hypot(h.x - a.x, h.z - a.z))))[0];
    p.x = sp.x; p.y = sp.y; p.z = sp.z; p.vy = 0;
  }

  // ---------- bonus eşyalar ----------
  useBonus(id: string) {
    const s = this.players.get(id);
    if (!s || s.role !== "survivor" || s.state !== "alive" || s.hidden || s.inCar || s.action?.lock) return;
    if (!s.bonus) { this.toast(s, "toast.noBonus", "warn"); return; }
    const f = this.forward(s);
    let target: PState | null = null, bd = 99, sawAny = false;
    for (const h of this.hunters()) {
      if (h.state !== "alive") continue;
      const dx = h.x - s.x, dz = h.z - s.z, d = Math.hypot(dx, dz);
      if (d > BONUS_RANGE || Math.abs(h.y - s.y) > 2) continue;
      if (d > 0.5 && (dx * f.x + dz * f.z) / d < 0.88) continue;
      if (!lineOfSight({ x: s.x, y: s.y, z: s.z }, { x: h.x, y: h.y, z: h.z }, this.dyn)) continue;
      sawAny = true;
      if (!canApplyControl(h, this.now)) continue;
      if (d < bd) { bd = d; target = h; }
    }
    if (!target) { this.toast(s, sawAny ? "toast.immune" : "toast.noTarget", "warn"); return; }
    const kind = s.bonus;
    if (!applyControl(target, kind, this.now)) return;
    s.bonus = null;
    this.setFx(s, "use", 0.6);
    this.sound(kind, s.x, s.y + 1, s.z, 0.4, s, true, 0.6);
    if (kind === "freeze") { this.fxTo(target, "frozen", 2); this.setFx(target, "frozen", 2); }
    else { this.fxTo(target, "blind", 5); this.setFx(target, "blind", 5); }
    this.toast(s, kind === "freeze" ? "toast.freezeHit" : "toast.flashHit", "good");
  }

  // ---------- tuzaklar ----------
  placeTrap(id: string) {
    const h = this.players.get(id);
    if (!h || h.role !== "hunter" || !this.canAct(h) || h.hidden) return;
    this.trapPool.active = this.traps.length;
    const st = trapPlacementStatus(this.trapPool, this.now);
    if (st !== "ok") { this.toast(h, st === "cooldown" ? "toast.trapCooldown" : "toast.trapLimit", "warn"); return; }
    const f = this.forward(h);
    const x = h.x + f.x * 1.4, z = h.z + f.z * 1.4;
    const v = validateTrapSpot(x, h.y, z);
    if (!v.ok) { this.toast(h, `toast.trapInvalid.${v.reason}`, "warn"); return; }
    if (this.traps.some((t) => Math.hypot(t.x - x, t.z - z) < 1.2 && Math.abs(t.y - v.y) < 1)) { this.toast(h, "toast.trapInvalid.near", "warn"); return; }
    if (blockedAt(x, z, v.y, this.dyn, 0.3)) { this.toast(h, "toast.trapInvalid.blocked", "warn"); return; }
    this.traps.push({ id: `t${++this.nid}`, x: r2(x), y: v.y, z: r2(z), expiresAt: this.now + TRAP_LIFETIME });
    this.trapPool.lastPlacedAt = this.now;
    this.trapPool.active = this.traps.length;
    this.setFx(h, "trap", 0.9);
    this.sound("trap_set", x, v.y, z, 0.25, h);
  }

  // ---------- ping ----------
  ping(id: string, kind: PingKind) {
    const p = this.players.get(id);
    if (!p || p.state === "respawning" || !["item", "help", "exit", "danger"].includes(kind) || this.now - p.lastPingAt < 1.2) return;
    p.lastPingAt = this.now;
    const f = this.forward(p);
    let d = 0;
    while (d < 8 && !blockedAt(p.x + f.x * (d + 0.5), p.z + f.z * (d + 0.5), p.y, this.dyn, 0.15)) d += 0.5;
    const x = p.x + f.x * d, z = p.z + f.z * d;
    for (const q of this.players.values()) {
      if (q.role !== p.role || q.isDummy) continue;
      this.emit(q.id, { t: "ping", id: `p${++this.nid}`, kind, x: r2(x), y: r2(p.y + 1.1), z: r2(z), from: p.name, ttl: PING_LIFETIME });
    }
  }

  // ---------- ana döngü ----------
  tick() {
    if (this.finished) return;
    this.now += TICK_DT;
    this.tickN++;
    for (const p of this.players.values()) this.stepPlayer(p);
    // tuzaklar
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const t = this.traps[i];
      if (this.now >= t.expiresAt) { this.traps.splice(i, 1); continue; }
      for (const s of this.survivors()) {
        if (s.state !== "alive" || s.hidden || s.inCar || s.action?.kind === "travel") continue;
        if (Math.hypot(s.x - t.x, s.z - t.z) < TRAP_TRIGGER_RADIUS && Math.abs(s.y - t.y) < 1.1) {
          this.traps.splice(i, 1);
          s.slowUntil = Math.max(s.slowUntil, this.now + TRAP_SLOW_SECONDS); // sabit çarpan: katlanmaz
          if (s.action && !s.action.lock) s.action = null;
          this.setFx(s, "hit", 0.6);
          this.fxTo(s, "trap", TRAP_SLOW_SECONDS);
          this.sound("trap_snap", t.x, t.y, t.z, 0.95, s, true, 0);
          break;
        }
      }
    }
    this.trapPool.active = this.traps.length;
    // araba
    if (this.exits.carStarted && !this.exits.carGone && this.now >= this.engineAt) {
      this.engineAt = this.now + 3;
      const any = this.survivors()[0];
      this.sound("engine", CAR.x, 1, CAR.z, 0.9, any, true, 0.2);
    }
    if (this.carDepartAt !== null && this.now >= this.carDepartAt && !this.exits.carGone) {
      this.exits.carGone = true;
      for (const s of this.survivors()) if (s.inCar) { s.inCar = false; this.escape(s); }
      this.sound("escape", CAR.x, 1, CAR.z, 1);
    }
    // sonuç
    if (!this.pending) {
      const sv = this.survivors();
      const escaped = sv.filter((s) => s.state === "escaped").length;
      const active = sv.filter((s) => s.state === "alive" || s.state === "respawning").length;
      const out = evaluateOutcome({ mode: this.mode, escaped, active, timeUp: this.now >= MATCH_SECONDS });
      if (out) this.pending = { ...out, at: this.now + (out.reason === "escaped" ? 3 : 1.2) };
    } else if (this.now >= this.pending.at) this.finish(this.pending.winner, this.pending.reason);
    if (this.tickN % SNAPSHOT_EVERY === 0) this.sendSnapshots();
  }

  private escape(s: PState) {
    s.state = "escaped"; s.escapedAt = this.now; s.action = null;
    if (s.hidden) { this.hideOcc.delete(s.hidden); s.hidden = null; }
    this.setFx(s, "escape", 2);
    this.fxTo(s, "escaped");
    this.pickSpectate(s);
  }

  private stepPlayer(p: PState) {
    this.processCmds(p);
    if (p.state === "respawning" && this.now >= p.respawnAt) {
      this.teleportSafe(p);
      p.state = "alive"; p.protectUntil = this.now + RESPAWN_PROTECT_SECONDS;
      p.slowUntil = 0; this.setFx(p, "respawn", RESPAWN_PROTECT_SECONDS);
      this.fxTo(p, "respawn", RESPAWN_PROTECT_SECONDS);
    }
    if (p.fx && this.now >= p.fx.until) p.fx = null;
    const a = p.action;
    if (a) {
      if (p.state !== "alive") p.action = null;
      else if (this.now - a.t0 >= a.dur) { p.action = null; this.finishAction(p, a); }
      else if (a.kind === "disarm" && !this.traps.some((t) => t.id === a.id)) p.action = null;
    }
    // ön kapıdan kaçış
    if (p.role === "survivor" && p.state === "alive" && !p.inCar && this.exits.frontOpen && p.y < 1 && p.x >= FRONT_EXIT_ZONE.x0 && p.x <= FRONT_EXIT_ZONE.x1 && p.z >= FRONT_EXIT_ZONE.z0 && p.z <= FRONT_EXIT_ZONE.z1) {
      this.sound("escape", p.x, p.y + 1, p.z, 0.5, p, false);
      this.escape(p);
    }
  }

  private finish(winner: Role, reason: string) {
    this.finished = true;
    this.result = {
      t: "results", winner, reason,
      players: [...this.players.values()].map((p) => ({
        id: p.id, name: p.name, role: p.role, escaped: p.state === "escaped", eliminated: p.state === "eliminated", lives: Math.max(0, p.lives), catches: p.catches,
      })),
    };
    for (const p of this.players.values()) if (!p.isDummy) this.emit(p.id, this.result);
  }

  // ---------- anlık görüntü ----------
  private animOf(p: PState): AnimState {
    if (p.state === "respawning") return "down";
    if (p.hidden) return "hide";
    if (p.fx && p.fx.name !== "respawn" && p.fx.name !== "escape" && p.fx.name !== "hide" && p.fx.name !== "unhide") return p.fx.name;
    if (p.fx) return p.fx.name;
    if (this.now < p.frozenUntil) return "frozen";
    if (this.now < p.blindUntil) return "blind";
    if (p.action) return p.action.kind === "travel" ? "hide" : "interact";
    if (p.moving) return p.sneak ? "sneak" : "walk";
    return "idle";
  }
  private viewOf(p: PState): PState {
    if ((p.state === "eliminated" || p.state === "escaped") && p.spectate) {
      const t = this.players.get(p.spectate);
      if (t && t.state === "alive") return t;
      this.pickSpectate(p);
      const t2 = p.spectate ? this.players.get(p.spectate) : undefined;
      if (t2) return t2;
    }
    return p;
  }

  private youState(p: PState): YouState {
    const now = this.now;
    const t = p.state === "alive" && !p.inCar ? this.findTarget(p) : null;
    const a = p.action;
    return {
      id: p.id, role: p.role, state: p.state, x: r2(p.x), y: r2(p.y), z: r2(p.z), vy: r2(p.vy), ack: p.lastSeq, lives: p.lives,
      inv: [...p.inv], bonus: p.bonus, hidden: !!p.hidden, traveling: a?.kind === "travel", canMove: this.canMove(p), speedMul: this.speedMul(p),
      respawnLeft: p.state === "respawning" ? Math.max(0, p.respawnAt - now) : 0, protect: now < p.protectUntil,
      frozen: Math.max(0, p.frozenUntil - now), blind: Math.max(0, p.blindUntil - now), immune: Math.max(0, p.immuneUntil - now), slow: Math.max(0, p.slowUntil - now),
      action: a ? { kind: a.kind, progress: Math.min(1, (now - a.t0) / a.dur), label: `act.${a.kind}` } : null,
      prompt: t ? { id: t.id, label: t.key } : null,
      trapCooldown: p.role === "hunter" ? trapCooldownLeft(this.trapPool, now) : 0, trapsActive: this.traps.length,
      spectating: p.spectate,
    };
  }

  private sendSnapshots() {
    const sv = this.survivors();
    const escaped = sv.filter((s) => s.state === "escaped").length;
    const survivorsLeft = sv.filter((s) => s.state === "alive" || s.state === "respawning").length;
    const doors = DOORS.map((d) => ({ id: d.id, open: this.doorState.get(d.id)!.open, locked: this.doorState.get(d.id)!.locked }));
    const traps: TrapState[] = this.traps.map((t) => ({ id: t.id, x: t.x, y: t.y, z: t.z, left: Math.max(0, t.expiresAt - this.now) }));
    const held = (k: ObjectiveItem) => this.consumed[k] || sv.some((s) => s.inv.includes(k));
    for (const p of this.players.values()) {
      if (p.isDummy || !p.connected) continue;
      const view = this.viewOf(p);
      const eyeV = { x: view.x, y: view.y, z: view.z };
      const players: PlayerView[] = [];
      for (const q of this.players.values()) {
        if (q.id === p.id && view === p) continue;
        if (q.id === view.id && view !== p) { /* izlenen oyuncu da gösterilir */ }
        const same = q.role === view.role;
        if (q.state === "respawning" || q.state === "eliminated" || q.inCar) continue;
        if (q.state === "escaped" && this.now - q.escapedAt > 2.2) continue;
        if (q.action?.kind === "travel") continue;
        if (!same) {
          if (q.hidden) continue;
          if (Math.hypot(q.x - eyeV.x, q.z - eyeV.z) > VISION_RANGE) continue;
          if (!lineOfSight(eyeV, { x: q.x, y: q.y, z: q.z }, this.dyn)) continue;
        } else if (q.hidden) continue;
        players.push({
          id: q.id, name: q.name, role: q.role, x: r2(q.x), y: r2(q.y), z: r2(q.z), yaw: r2(q.yaw), anim: this.animOf(q), speed: r2(q.speedNow),
          protect: this.now < q.protectUntil, slowed: this.now < q.slowUntil, idx: q.idx,
        });
      }
      const isSurv = p.role === "survivor";
      const items: ItemState[] = isSurv ? this.items.map((i) => ({ id: i.id, type: i.type, x: r2(i.x), y: r2(i.y), z: r2(i.z) })) : [];
      const hideOcc = isSurv ? [...this.hideOcc.keys()] : [];
      const snap: Snapshot = {
        t: "snap", time: Math.max(0, MATCH_SECONDS - this.now), headStart: this.headStartLeft, phase: "playing", you: this.youState(p), players, doors, items, traps,
        exits: this.exits, hideOcc, escaped, need: escapeRequirement(this.mode), survivorsLeft,
        objectives: isSurv
          ? { frontKey: held("frontKey"), boltCutters: held("boltCutters"), carKey: held("carKey"), fuelCan: held("fuelCan") }
          : { frontKey: false, boltCutters: false, carKey: false, fuelCan: false },
      };
      this.emit(p.id, snap);
    }
  }
}
