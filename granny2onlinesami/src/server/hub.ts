// Oda / lobi yöneticisi. Tek süreç içinde çalışan otoriter oyun sunucusu (globalThis üzerinde tekil).
import { randomBytes } from "node:crypto";
import {
  DEFAULT_LIVES, LOBBY_COUNTDOWN_SECONDS, MAX_LIVES, MIN_LIVES, RECONNECT_GRACE_SECONDS, ROOM_SIZE, TICK_DT, TICK_RATE,
} from "../shared/constants";
import type { ClientMsg, LobbyPlayer, LobbyState, Role, RoomSettings, ServerMsg } from "../shared/protocol";
import { createRng, hunterCount, pickHunters } from "../shared/rules";
import { Match } from "./match";

interface Session {
  id: string; token: string; name: string; roomCode: string | null; send: ((m: ServerMsg) => void) | null;
  disconnectedAt: number | null; isDummy: boolean; lastSeen: number;
}
interface Member { s: Session; ready: boolean; volunteer: boolean; role?: Role }
interface Room {
  code: string; isPrivate: boolean; hostId: string; settings: RoomSettings; members: Member[]; phase: LobbyState["phase"]; countdown: number;
  hostPick: string[]; match: Match | null; lastHunters: string[]; createdAt: number;
}

const CODE_CHARS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const clean = (n: unknown) => {
  const s = String(n ?? "").replace(/[\u0000-\u001f<>]/g, "").trim().slice(0, 16);
  return s || "Oyuncu";
};

export class Hub {
  sessions = new Map<string, Session>();
  byId = new Map<string, Session>();
  rooms = new Map<string, Room>();
  private last = Date.now();
  private acc = 0;
  private sec = 0;
  private timer: ReturnType<typeof setInterval>;

  constructor() {
    this.timer = setInterval(() => this.loop(), Math.round(1000 / TICK_RATE));
    (this.timer as unknown as { unref?: () => void }).unref?.();
  }

  // ---------- oturumlar ----------
  hello(name: string) {
    const token = randomBytes(16).toString("hex");
    const id = randomBytes(4).toString("hex");
    const s: Session = { id, token, name: clean(name), roomCode: null, send: null, disconnectedAt: Date.now(), isDummy: false, lastSeen: Date.now() };
    this.sessions.set(token, s); this.byId.set(id, s);
    return { token, id };
  }
  hasToken(token: string) { return this.sessions.has(token); }

  attach(token: string, send: (m: ServerMsg) => void) {
    const s = this.sessions.get(token);
    if (!s) return null;
    s.send = send; s.disconnectedAt = null; s.lastSeen = Date.now();
    send({ t: "welcome", token, id: s.id });
    const room = s.roomCode ? this.rooms.get(s.roomCode) : undefined;
    if (room) {
      room.match?.setConnected(s.id, true);
      if (room.phase === "playing" && room.match) {
        const me = room.match.players.get(s.id);
        if (me) send({ t: "start", role: me.role, mode: room.settings.mode, teammates: [...room.match.players.values()].filter((p) => p.role === me.role && p.id !== s.id).map((p) => p.name), seed: 0 });
      }
      if (room.phase === "ended" && room.match?.result) send(room.match.result);
      this.broadcast(room);
    } else send({ t: "lobby", lobby: null });
    return () => {
      if (s.send === send) {
        s.send = null; s.disconnectedAt = Date.now();
        const r = s.roomCode ? this.rooms.get(s.roomCode) : undefined;
        if (r) { r.match?.setConnected(s.id, false); this.broadcast(r); }
      }
    };
  }

  private sendTo(id: string, msg: ServerMsg) {
    const s = this.byId.get(id);
    if (s?.send) { try { s.send(msg); } catch { /* akış kapandı */ } }
  }
  private err(s: Session, message: string) { s.send?.({ t: "error", message }); }

  // ---------- lobi durumu ----------
  private lobbyFor(room: Room, youId: string): LobbyState {
    const players: LobbyPlayer[] = room.members.map((m) => ({
      id: m.s.id, name: m.s.name, ready: m.ready, volunteer: m.volunteer, connected: m.s.isDummy || !!m.s.send, isHost: m.s.id === room.hostId, isDummy: m.s.isDummy,
      role: room.phase === "playing" || room.phase === "ended" ? m.role : undefined,
    }));
    return { code: room.code, isPrivate: room.isPrivate, phase: room.phase, countdown: Math.ceil(room.countdown), settings: room.settings, players, hostPick: room.hostPick, youId };
  }
  private broadcast(room: Room) {
    for (const m of room.members) if (!m.s.isDummy && m.s.send) m.s.send({ t: "lobby", lobby: this.lobbyFor(room, m.s.id) });
  }

  // ---------- oda işlemleri ----------
  private newCode() {
    for (;;) {
      let c = "";
      for (let i = 0; i < 5; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      if (!this.rooms.has(c)) return c;
    }
  }
  private roomOf(s: Session) { return s.roomCode ? this.rooms.get(s.roomCode) : undefined; }
  private createRoom(s: Session, isPrivate: boolean) {
    this.leave(s);
    const room: Room = {
      code: this.newCode(), isPrivate, hostId: s.id, settings: { mode: "classic", hunterSelect: "random", lives: DEFAULT_LIVES },
      members: [{ s, ready: false, volunteer: false }], phase: "lobby", countdown: 0, hostPick: [], match: null, lastHunters: [], createdAt: Date.now(),
    };
    this.rooms.set(room.code, room);
    s.roomCode = room.code;
    this.broadcast(room);
  }
  private join(s: Session, code: string) {
    const room = this.rooms.get(code.toUpperCase().trim());
    if (!room) return this.err(s, "err.noRoom");
    if (room.members.some((m) => m.s.id === s.id)) return this.broadcast(room);
    if (room.phase === "playing" || room.phase === "ended") return this.err(s, "err.inProgress");
    if (room.members.length >= ROOM_SIZE) return this.err(s, "err.roomFull");
    this.leave(s);
    room.members.push({ s, ready: false, volunteer: false });
    s.roomCode = room.code;
    this.afterChange(room);
  }
  private quick(s: Session) {
    this.leave(s);
    const room = [...this.rooms.values()].find((r) => !r.isPrivate && r.phase === "lobby" && r.members.length < ROOM_SIZE);
    if (room) this.join(s, room.code); else this.createRoom(s, false);
  }
  private leave(s: Session) {
    const room = this.roomOf(s);
    s.roomCode = null;
    if (!room) return;
    room.members = room.members.filter((m) => m.s.id !== s.id);
    room.hostPick = room.hostPick.filter((id) => id !== s.id);
    if (room.phase === "playing") { room.match?.setConnected(s.id, false); }
    const humans = room.members.filter((m) => !m.s.isDummy);
    if (humans.length === 0) { this.dropRoom(room); return; }
    if (room.hostId === s.id) room.hostId = humans[0].s.id;
    this.afterChange(room);
    s.send?.({ t: "lobby", lobby: null });
  }
  private dropRoom(room: Room) {
    for (const m of room.members) { m.s.roomCode = null; if (m.s.isDummy) { this.byId.delete(m.s.id); } }
    this.rooms.delete(room.code);
  }
  private afterChange(room: Room) {
    if (room.phase === "lobby" || room.phase === "countdown") {
      const full = room.members.length === ROOM_SIZE;
      const all = room.members.every((m) => m.ready || m.s.isDummy);
      if (full && all) { if (room.phase === "lobby") { room.phase = "countdown"; room.countdown = LOBBY_COUNTDOWN_SECONDS; } }
      else { room.phase = "lobby"; room.countdown = 0; }
    }
    this.broadcast(room);
  }

  private startMatch(room: Room) {
    const ids = room.members.map((m) => m.s.id);
    const rng = createRng((Date.now() ^ (Math.random() * 1e9)) >>> 0);
    const hunters = pickHunters({
      mode: room.settings.mode, select: room.settings.hunterSelect, playerIds: ids, volunteers: room.members.filter((m) => m.volunteer).map((m) => m.s.id),
      hostPick: room.hostPick, isPrivate: room.isPrivate, lastHunters: room.lastHunters, rng,
    });
    room.lastHunters = hunters;
    for (const m of room.members) m.role = hunters.includes(m.s.id) ? "hunter" : "survivor";
    const match = new Match({
      players: room.members.map((m) => ({ id: m.s.id, name: m.s.name, role: m.role!, isDummy: m.s.isDummy })),
      settings: { ...room.settings }, seed: Math.floor(rng() * 2 ** 31), emit: (id, msg) => this.sendTo(id, msg),
    });
    for (const m of room.members) if (!m.s.send && !m.s.isDummy) match.setConnected(m.s.id, false);
    room.match = match; room.phase = "playing"; room.countdown = 0;
    for (const m of room.members) {
      this.sendTo(m.s.id, { t: "start", role: m.role!, mode: room.settings.mode, teammates: room.members.filter((o) => o.role === m.role && o.s.id !== m.s.id).map((o) => o.s.name), seed: 0 });
    }
    this.broadcast(room);
  }

  // ---------- mesaj işleme ----------
  handle(token: string, msgs: ClientMsg[]) {
    const s = this.sessions.get(token);
    if (!s || !Array.isArray(msgs)) return;
    s.lastSeen = Date.now();
    for (const m of msgs.slice(0, 40)) {
      try { this.handleOne(s, m); } catch (e) { console.error("[hub] mesaj hatası", e); }
    }
  }
  private handleOne(s: Session, m: ClientMsg) {
    if (!m || typeof m !== "object") return;
    switch (m.t) {
      case "create": s.name = clean(m.name); return this.createRoom(s, m.isPrivate !== false);
      case "join": s.name = clean(m.name); return this.join(s, String(m.code ?? ""));
      case "quick": s.name = clean(m.name); return this.quick(s);
      case "leave": return this.leave(s);
    }
    const room = this.roomOf(s);
    if (!room) return;
    const me = room.members.find((x) => x.s.id === s.id);
    if (!me) return;
    const isHost = room.hostId === s.id;
    const lobbyPhase = room.phase === "lobby" || room.phase === "countdown";
    switch (m.t) {
      case "ready": if (lobbyPhase) { me.ready = !!m.ready; this.afterChange(room); } return;
      case "volunteer": if (lobbyPhase) { me.volunteer = !!m.volunteer; this.afterChange(room); } return;
      case "settings": {
        if (!isHost || !lobbyPhase) return;
        const st = m.settings ?? {};
        if (st.mode === "classic" || st.mode === "double") { room.settings.mode = st.mode; room.hostPick = []; }
        if (st.hunterSelect === "random" || st.hunterSelect === "volunteer" || (st.hunterSelect === "host" && room.isPrivate)) room.settings.hunterSelect = st.hunterSelect;
        if (typeof st.lives === "number" && room.isPrivate) room.settings.lives = Math.max(MIN_LIVES, Math.min(MAX_LIVES, Math.round(st.lives)));
        for (const x of room.members) if (!x.s.isDummy) x.ready = false;
        return this.afterChange(room);
      }
      case "pick": {
        if (!isHost || !lobbyPhase || !room.isPrivate) return;
        const n = hunterCount(room.settings.mode);
        room.hostPick = (Array.isArray(m.ids) ? m.ids : []).filter((id) => room.members.some((x) => x.s.id === id)).slice(0, n);
        return this.afterChange(room);
      }
      case "dummy": {
        if (!isHost || !lobbyPhase || !room.isPrivate || room.members.length >= ROOM_SIZE) return;
        const id = randomBytes(4).toString("hex");
        const n = room.members.filter((x) => x.s.isDummy).length + 1;
        const d: Session = { id, token: "dummy-" + id, name: `Kukla ${n}`, roomCode: room.code, send: null, disconnectedAt: null, isDummy: true, lastSeen: Date.now() };
        this.byId.set(id, d);
        room.members.push({ s: d, ready: true, volunteer: false });
        return this.afterChange(room);
      }
      case "rematch": {
        if (room.phase !== "ended") return;
        room.members = room.members.filter((x) => x.s.isDummy || x.s.send);
        for (const x of room.members) { x.ready = x.s.isDummy; x.role = undefined; }
        me.ready = true;
        room.phase = "lobby"; room.match = null; room.countdown = 0;
        return this.afterChange(room);
      }
    }
    const match = room.match;
    if (!match || room.phase !== "playing") return;
    switch (m.t) {
      case "cmds": return match.onCmds(s.id, m.cmds);
      case "interact": return match.interact(s.id);
      case "attack": return match.attack(s.id);
      case "bonus": return match.useBonus(s.id);
      case "trap": return match.placeTrap(s.id);
      case "drop": return match.drop(s.id);
      case "ping": return match.ping(s.id, m.kind);
      case "spectate": return match.spectate(s.id);
      case "cancel": return match.cancel(s.id);
    }
  }

  // ---------- döngü ----------
  private loop() {
    const now = Date.now();
    this.acc += Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    let n = 0;
    while (this.acc >= TICK_DT && n < 5) {
      this.acc -= TICK_DT; n++;
      for (const room of this.rooms.values()) this.tickRoom(room);
    }
    this.sec += 1;
    if (this.sec >= TICK_RATE) { this.sec = 0; this.housekeeping(now); }
  }
  private tickRoom(room: Room) {
    if (room.phase === "countdown") {
      room.countdown -= TICK_DT;
      if (Math.ceil(room.countdown + TICK_DT) !== Math.ceil(room.countdown)) this.broadcast(room);
      if (room.countdown <= 0) this.startMatch(room);
    } else if (room.phase === "playing" && room.match) {
      room.match.tick();
      if (room.match.finished) { room.phase = "ended"; this.broadcast(room); }
    }
  }
  private housekeeping(now: number) {
    for (const room of [...this.rooms.values()]) {
      for (const m of [...room.members]) {
        if (m.s.isDummy || m.s.send) continue;
        if (m.s.disconnectedAt && now - m.s.disconnectedAt > RECONNECT_GRACE_SECONDS * 1000) {
          if (room.phase === "playing") continue; // maçta karakter yerinde kalır
          this.leave(m.s);
        }
      }
      const r = this.rooms.get(room.code);
      if (!r) continue;
      const humansOnline = r.members.some((m) => !m.s.isDummy && m.s.send);
      const lastSeen = Math.max(...r.members.map((m) => (m.s.isDummy ? 0 : m.s.disconnectedAt ?? now)));
      if (!humansOnline && now - lastSeen > RECONNECT_GRACE_SECONDS * 1000) this.dropRoom(r);
    }
    for (const [token, s] of this.sessions) {
      if (!s.roomCode && !s.send && s.disconnectedAt && now - s.disconnectedAt > 120000) { this.sessions.delete(token); this.byId.delete(s.id); }
    }
  }
}

const g = globalThis as typeof globalThis & { __hollowHub?: Hub };
export function getHub(): Hub {
  if (!g.__hollowHub) g.__hollowHub = new Hub();
  return g.__hollowHub;
}
