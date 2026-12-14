// İstemci oyun motoru: render, girdi, tahmin/uzlaştırma, uzak oyuncu enterpolasyonu, ses ve efektler.
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { EYE_HEIGHT, HUNTER_SPEED, SNEAK_FACTOR, SURVIVOR_SPEED, TICK_DT } from "@/shared/constants";
import { DOOR_BOXES, EXIT_POINTS, HIDE_SPOTS, insideHouse, surfaceMatAt, wallsBetween, type Box } from "@/shared/map";
import { applyCmd, type Kin } from "@/shared/movement";
import type { AnimState, FloorId, PingKind, Role, ServerMsg, Snapshot, SoundKind } from "@/shared/protocol";
import { validateTrapSpot } from "@/shared/rules";
import { t } from "@/shared/strings";
import { AudioEngine } from "../audio/audio";
import { Net } from "../network/net";
import type { Settings } from "../settings";
import { createAvatar, loadModelManifest, type AvatarLike } from "./avatar";
import { World } from "./world";

export interface Toast { id: number; text: string; tone: string; until: number }
export interface HudState {
  snap: Snapshot | null; locked: boolean; wheelOpen: boolean; wheelSel: number; showMap: boolean; toasts: Toast[]; captions: { id: number; text: string }[];
  trapValid: boolean | null; rtt: number; hurt: number; fps: number; lowSpeedFx: boolean; pingLabels: { id: number; text: string }[];
}
export interface NoiseMark { id: string; x: number; y: number; z: number; floor: FloorId; loud: number; born: number; ttl: number }

interface Sample { t: number; x: number; y: number; z: number; yaw: number }
interface Remote { id: string; role: Role; avatar: AvatarLike; buf: Sample[]; anim: AnimState; speed: number; protect: boolean; lastSeen: number }
interface PingVis { id: string; sprite: THREE.Sprite; until: number }

const GRADE = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null }, time: { value: 0 }, blind: { value: 0 }, frozen: { value: 0 }, hurt: { value: 0 }, flash: { value: 0 }, hide: { value: 0 }, grain: { value: 0.045 },
  },
  vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time, blind, frozen, hurt, flash, hide, grain; varying vec2 vUv;
    float rnd(vec2 co){ return fract(sin(dot(co, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      uv.x += sin(uv.y * 40.0 + time * 3.0) * 0.003 * blind;
      vec3 c = texture2D(tDiffuse, uv).rgb;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, 0.88);
      c *= mix(vec3(0.95, 1.0, 1.06), vec3(1.05, 1.0, 0.95), smoothstep(0.1, 0.7, l));
      vec2 q = uv - 0.5;
      c *= clamp(1.0 - dot(q, q) * 1.2, 0.0, 1.0);
      c += (rnd(uv * vec2(1920.0, 1080.0) + time) - 0.5) * grain;
      c = mix(c, c * vec3(0.6, 0.85, 1.25) + vec3(0.02, 0.05, 0.1), frozen * 0.75);
      c = mix(c, vec3(0.55, 0.0, 0.0), hurt * 0.4 * smoothstep(0.25, 1.0, length(q) * 1.6));
      c *= 1.0 - blind;
      c += vec3(blind * 0.012 * rnd(uv + time));
      c = mix(c, vec3(1.0), flash);
      c *= 1.0 - hide * 0.7 * (0.55 + 0.45 * step(0.5, fract(uv.x * 14.0)));
      gl_FragColor = vec4(c, 1.0);
    }`,
};

const CAPTIONABLE: SoundKind[] = ["door", "door_creak", "creak", "chain", "unlock", "engine", "trap_snap", "drop", "chute", "bookshelf", "crawl", "catch", "freeze", "flash", "disarm", "step_glass", "step_gravel", "fuel", "hit", "step_wood", "step_tile", "step_concrete", "step_grass", "step_soil", "step_carpet"];

export class Engine {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); camera: THREE.PerspectiveCamera; composer: EffectComposer;
  private grade: ShaderPass; private bloom: UnrealBloomPass;
  world!: World; audio = new AudioEngine();
  private raf = 0; private last = performance.now(); private acc = 0; private time = 0;
  private me: Kin = { x: 0, y: 0, z: 0, vy: 0 };
  private yaw = 0; private pitch = 0; private seq = 0; private pending: { seq: number; mx: number; mz: number; yaw: number; pitch: number; sneak: boolean }[] = [];
  private offset = new THREE.Vector3(); private eyeY = EYE_HEIGHT;
  private keys = new Set<string>();
  snap: Snapshot | null = null; private dyn: Box[] = [];
  private remotes = new Map<string, Remote>();
  private noises: NoiseMark[] = [];
  private toasts: Toast[] = []; private captions: { id: number; text: string; until: number }[] = []; private pingLabels: { id: number; text: string; until: number }[] = [];
  private pings: PingVis[] = [];
  private nid = 1; private lastCap = new Map<string, number>();
  locked = false; private fallback = false; overlay = false;
  private wheelOpen = false; private wheelAcc = { x: 0, y: 0 }; private wheelSel = -1; private showMap = false;
  private bobPhase = 0; private stepAcc = 0; private shake = 0; private hurt = 0;
  private hideAmt = 0; private landmarkAt = 0; private fxBlind = 0;
  private trapGhost: THREE.Group; private trapValid: boolean | null = null;
  private claws: THREE.Group; private lunge = 0;
  private eyeLight: THREE.PointLight;
  private hudTimer = 0; private frames = 0; private fps = 60; private fpsT = 0;
  private unsub: () => void; private disposed = false;
  onHud: ((h: HudState) => void) | null = null;
  private resizeObs: ResizeObserver;
  private lastHideId: string | null = null;

  constructor(private canvas: HTMLCanvasElement, private net: Net, public role: Role, public settings: Settings) {
    const q = settings.quality;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: q !== "low", powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.25;
    this.renderer.shadowMap.enabled = q !== "low"; this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene.background = new THREE.Color(0x05080e);
    this.scene.fog = new THREE.FogExp2(0x070c14, 0.02);
    this.camera = new THREE.PerspectiveCamera(settings.fov, 16 / 9, 0.05, 260);
    this.scene.add(this.camera);
    this.eyeLight = new THREE.PointLight(0xffe2b8, 3.2, 9, 2); this.camera.add(this.eyeLight);
    this.world = new World(this.scene, q, this.renderer.capabilities.getMaxAnisotropy());
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.28, 0.5, 0.92);
    this.bloom.enabled = q !== "low"; this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GRADE); this.composer.addPass(this.grade);
    // Ön izleme / avcı pençeleri
    this.trapGhost = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.04, 6, 20), new THREE.MeshBasicMaterial({ color: 0x40ff60, transparent: true, opacity: 0.6, depthWrite: false })); ring.rotation.x = Math.PI / 2; ring.position.y = 0.06;
    this.trapGhost.add(ring); this.trapGhost.visible = false; this.scene.add(this.trapGhost);
    this.claws = new THREE.Group();
    const cm = new THREE.MeshStandardMaterial({ color: 0x15110f, roughness: 0.8 });
    for (const sx of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.7), cm); arm.position.set(sx * 0.32, -0.28, -0.55); arm.rotation.y = -sx * 0.12; this.claws.add(arm);
      for (let f = 0; f < 3; f++) { const fi = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.2, 5), new THREE.MeshStandardMaterial({ color: 0xcfc9bd })); fi.rotation.x = -Math.PI / 2; fi.position.set(sx * 0.32 + (f - 1) * 0.03, -0.28, -0.95); this.claws.add(fi); }
    }
    this.claws.visible = role === "hunter"; this.camera.add(this.claws);

    this.unsub = net.on((m) => this.onMsg(m));
    window.addEventListener("keydown", this.onKeyDown); window.addEventListener("keyup", this.onKeyUp); window.addEventListener("blur", this.onBlur);
    document.addEventListener("mousemove", this.onMouseMove); canvas.addEventListener("mousedown", this.onMouseDown);
    document.addEventListener("pointerlockchange", this.onLockChange); document.addEventListener("pointerlockerror", this.onLockError);
    this.resizeObs = new ResizeObserver(() => this.resize()); this.resizeObs.observe(canvas.parentElement ?? canvas);
    this.resize();
    for (const h of HIDE_SPOTS) this.hideIndex.set(h.id, { x: h.x, z: h.z });
    void loadModelManifest();
    void this.audio.init(settings).catch(() => { /* ses kullanıcı etkileşimiyle açılır */ });
    this.raf = requestAnimationFrame(this.loop);
  }

  // ---------- ayarlar ----------
  applySettings(s: Settings) {
    this.settings = s; this.camera.fov = s.fov; this.camera.updateProjectionMatrix(); this.audio.setVolumes(s); this.resize();
  }
  private resize() {
    const p = this.canvas.parentElement ?? this.canvas; const w = Math.max(2, p.clientWidth), h = Math.max(2, p.clientHeight);
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio : 1;
    const q = this.settings.quality;
    const pr = q === "low" ? Math.min(dpr, 1) * 0.75 : q === "medium" ? Math.min(dpr, 1.25) : Math.min(dpr, 2);
    this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false); this.composer.setPixelRatio(pr); this.composer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  lock() { if (this.fallback) { this.locked = true; return; } try { void this.canvas.requestPointerLock(); } catch { this.fallback = true; this.locked = true; } void this.audio.init(this.settings); }
  get active() { return this.locked || this.fallback; }

  // ---------- girdi ----------
  private onLockChange = () => { this.locked = document.pointerLockElement === this.canvas; if (!this.locked) { this.keys.clear(); this.wheelOpen = false; } };
  private onLockError = () => { this.fallback = true; this.locked = true; };
  private onBlur = () => { this.keys.clear(); };
  private onMouseMove = (e: MouseEvent) => {
    if (!this.active || this.overlay) return;
    if (this.wheelOpen) { this.wheelAcc.x += e.movementX; this.wheelAcc.y += e.movementY; this.updateWheelSel(); return; }
    const s = 0.0022 * this.settings.sensitivity;
    this.yaw -= e.movementX * s; this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - e.movementY * s));
  };
  private onMouseDown = (e: MouseEvent) => {
    if (!this.active) { this.lock(); return; }
    if (e.button === 0 && !this.overlay) {
      if (this.role === "hunter") { this.net.send({ t: "attack" }); this.lunge = 1; }
      else if (this.snap?.you.state === "eliminated" || this.snap?.you.state === "escaped") this.net.send({ t: "spectate" });
    }
  };
  private updateWheelSel() {
    const { x, y } = this.wheelAcc;
    if (Math.hypot(x, y) < 25) { this.wheelSel = -1; return; }
    const a = Math.atan2(y, x); // 0 = sağ, saat yönü
    this.wheelSel = Math.round(((a + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 2)) % 4; // 0 sağ,1 aşağı,2 sol,3 yukarı
  }
  static PING_ORDER: PingKind[] = ["exit", "help", "danger", "item"]; // sağ, aşağı, sol, yukarı
  private onKeyDown = (e: KeyboardEvent) => {
    if (!this.active) return;
    if (e.code === "Tab") { e.preventDefault(); this.showMap = true; return; }
    if (e.repeat) return;
    if (e.code === "Escape" && this.fallback) { this.locked = false; this.fallback = false; return; }
    if (this.overlay) return;
    this.keys.add(e.code);
    switch (e.code) {
      case "KeyE": this.net.send({ t: "interact" }); break;
      case "KeyQ": this.net.send({ t: "bonus" }); break;
      case "KeyT": if (this.role === "hunter") this.net.send({ t: "trap" }); break;
      case "KeyF": this.net.send({ t: "drop" }); break;
      case "KeyG": this.wheelOpen = true; this.wheelAcc = { x: 0, y: 0 }; this.wheelSel = -1; break;
      case "Digit1": case "Digit2": case "Digit3": case "Digit4":
        if (this.wheelOpen) { this.sendPing(["item", "help", "exit", "danger"][Number(e.code.slice(5)) - 1] as PingKind); this.wheelOpen = false; }
        break;
      case "Space": if (this.snap && (this.snap.you.state === "eliminated" || this.snap.you.state === "escaped")) this.net.send({ t: "spectate" }); break;
    }
  };
  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    if (e.code === "Tab") { this.showMap = false; e.preventDefault(); }
    if (e.code === "KeyG" && this.wheelOpen) { this.wheelOpen = false; if (this.wheelSel >= 0) this.sendPing(Engine.PING_ORDER[this.wheelSel]); }
  };
  sendPing(kind: PingKind) { this.net.send({ t: "ping", kind }); }
  private key(...codes: string[]) { return codes.some((c) => this.keys.has(c)); }

  // ---------- ağ ----------
  private onMsg(m: ServerMsg) {
    switch (m.t) {
      case "snap": this.onSnap(m); break;
      case "sound": this.onSound(m); break;
      case "noise": this.noises.push({ id: m.id, x: m.x, y: m.y, z: m.z, floor: m.floor, loud: m.loud, born: performance.now(), ttl: m.ttl * 1000 }); break;
      case "ping": this.addPing(m.id, m.kind, m.x, m.y, m.z, m.from, m.ttl); break;
      case "toast": this.addToast(t(m.message), m.tone ?? "info"); break;
      case "fx":
        if (m.kind === "caught" || m.kind === "trap" || m.kind === "hit") { this.hurt = 1; this.shake = this.settings.reduceMotion ? 0 : 0.6; }
        if (m.kind === "blind") this.fxBlind = 1;
        break;
    }
  }
  private onSnap(s: Snapshot) {
    const first = !this.snap;
    this.snap = s;
    this.dyn = s.doors.filter((d) => !d.open).map((d) => DOOR_BOXES[d.id]).filter(Boolean);
    const y = s.you;
    if (first) { this.me = { x: y.x, y: y.y, z: y.z, vy: y.vy }; if (y.role === "survivor") this.yaw = 0; else this.yaw = Math.PI; }
    // Uzlaştırma
    this.pending = this.pending.filter((c) => c.seq > y.ack);
    const before = { x: this.me.x, y: this.me.y, z: this.me.z };
    const k: Kin = { x: y.x, y: y.y, z: y.z, vy: y.vy };
    const predictable = y.canMove && y.state === "alive" && !y.hidden && !y.traveling;
    if (predictable) {
      const base = (y.role === "hunter" ? HUNTER_SPEED : SURVIVOR_SPEED) * y.speedMul;
      for (const c of this.pending) applyCmd(k, c, base * (c.sneak ? SNEAK_FACTOR : 1), this.dyn, TICK_DT);
    }
    const ex = before.x - k.x, ey = before.y - k.y, ez = before.z - k.z;
    this.me = k;
    if (Math.hypot(ex, ez) > 3 || Math.abs(ey) > 2) this.offset.set(0, 0, 0); else this.offset.add(new THREE.Vector3(ex, ey, ez));
    // Uzak oyuncular
    const now = performance.now(); const seen = new Set<string>();
    for (const p of s.players) {
      seen.add(p.id);
      let r = this.remotes.get(p.id);
      if (!r) { const avatar = createAvatar(p.role, p.idx); this.scene.add(avatar.group); r = { id: p.id, role: p.role, avatar, buf: [], anim: p.anim, speed: 0, protect: false, lastSeen: now }; this.remotes.set(p.id, r); }
      r.buf.push({ t: now, x: p.x, y: p.y, z: p.z, yaw: p.yaw }); if (r.buf.length > 8) r.buf.shift();
      r.anim = p.anim; r.speed = p.speed; r.protect = p.protect; r.lastSeen = now;
    }
    this.world.applySnapshot(s, this.time);
    if (y.hidden && this.lastHideId === null) { this.lastHideId = "x"; }
    if (!y.hidden) this.lastHideId = null;
  }
  private onSound(m: Extract<ServerMsg, { t: "sound" }>) {
    const eye = this.eye();
    const occl = m.self ? 0 : wallsBetween(eye.x, eye.y, eye.z, m.x, m.y, m.z, this.dyn);
    this.audio.playAt(m.kind, m.x, m.y, m.z, m.loud, occl);
    if (m.kind === "door" || m.kind === "door_creak" || m.kind === "hide") {
      const near = this.nearestHide(m.x, m.z); if (near) this.world.openHideDoor(near);
    }
    if (this.settings.captions && !m.self && CAPTIONABLE.includes(m.kind)) {
      const dx = m.x - eye.x, dz = m.z - eye.z, d = Math.hypot(dx, dz);
      if (d < 24) {
        const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
        const df = (dx * fx + dz * fz) / (d || 1), dr = (dx * rx + dz * rz) / (d || 1);
        const dir = Math.abs(dr) > Math.abs(df) ? (dr > 0 ? t("dir.right") : t("dir.left")) : df > 0 ? t("dir.front") : t("dir.back");
        const text = `[${t("cap." + (m.kind.startsWith("step_") ? "step" : m.kind))} — ${dir}]`;
        const nowMs = performance.now();
        if (nowMs - (this.lastCap.get(text) ?? 0) > 900) {
          this.lastCap.set(text, nowMs);
          this.captions.push({ id: this.nid++, text, until: nowMs + 2600 }); if (this.captions.length > 4) this.captions.shift();
        }
      }
    }
  }
  private nearestHide(x: number, z: number): string | null {
    let best: string | null = null, bd = 2.5;
    for (const [id, h] of this.world.hideDoors) { void h; const p = this.hidePos(id); if (p) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = id; } } }
    return best;
  }
  private hidePos(id: string) { return this.hideIndex.get(id); }
  private hideIndex = new Map<string, { x: number; z: number }>();
  setHideSpots(list: { id: string; x: number; z: number }[]) { for (const h of list) this.hideIndex.set(h.id, { x: h.x, z: h.z }); }

  private addToast(text: string, tone: string) { this.toasts.push({ id: this.nid++, text, tone, until: performance.now() + 3200 }); if (this.toasts.length > 4) this.toasts.shift(); }
  private addPing(id: string, kind: PingKind, x: number, y: number, z: number, from: string, ttl: number) {
    const c = document.createElement("canvas"); c.width = 256; c.height = 96;
    const g = c.getContext("2d")!; const col = { item: "#ffd24a", help: "#ff5a4a", exit: "#5aff8a", danger: "#ff9a3a" }[kind];
    g.fillStyle = "rgba(0,0,0,0.6)"; g.beginPath(); g.roundRect(4, 20, 248, 60, 16); g.fill(); g.strokeStyle = col; g.lineWidth = 3; g.stroke();
    g.fillStyle = col; g.font = "bold 26px system-ui"; g.textAlign = "center"; g.fillText(t("ping." + kind), 128, 58);
    g.font = "16px system-ui"; g.fillStyle = "#ccc"; g.fillText(from, 128, 16);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true })); sp.scale.set(1.6, 0.6, 1); sp.position.set(x, y + 0.4, z); sp.renderOrder = 10;
    this.scene.add(sp); this.pings.push({ id, sprite: sp, until: performance.now() + ttl * 1000 });
    this.pingLabels.push({ id: this.nid++, text: `${from}: ${t("ping." + kind)}`, until: performance.now() + 4000 });
    this.audio.playLocal("ping", 0.4);
  }

  // ---------- yardımcılar ----------
  private eye() { return { x: this.me.x, y: this.me.y + EYE_HEIGHT, z: this.me.z }; }
  getMe() { return { x: this.me.x, y: this.me.y, z: this.me.z, yaw: this.yaw }; }
  getNoises() { const now = performance.now(); this.noises = this.noises.filter((n) => now - n.born < n.ttl); return this.noises; }
  private hudState(): HudState {
    const now = performance.now();
    this.toasts = this.toasts.filter((x) => x.until > now); this.captions = this.captions.filter((x) => x.until > now); this.pingLabels = this.pingLabels.filter((x) => x.until > now);
    return {
      snap: this.snap, locked: this.active, wheelOpen: this.wheelOpen, wheelSel: this.wheelSel, showMap: this.showMap, toasts: [...this.toasts], captions: this.captions.map((c) => ({ id: c.id, text: c.text })),
      trapValid: this.trapValid, rtt: Math.round(this.net.rtt), hurt: this.hurt, fps: Math.round(this.fps), lowSpeedFx: this.settings.reduceFx, pingLabels: this.pingLabels.map((p) => ({ id: p.id, text: p.text })),
    };
  }

  // ---------- simülasyon ----------
  private simTick() {
    const s = this.snap; if (!s) return;
    const y = s.you;
    const act = this.active && !this.overlay && !this.wheelOpen;
    let mx = 0, mz = 0;
    if (act) { mx = (this.key("KeyD", "ArrowRight") ? 1 : 0) - (this.key("KeyA", "ArrowLeft") ? 1 : 0); mz = (this.key("KeyW", "ArrowUp") ? 1 : 0) - (this.key("KeyS", "ArrowDown") ? 1 : 0); }
    const sneak = act && this.key("ShiftLeft", "ShiftRight");
    const cmd = { seq: ++this.seq, mx, mz, yaw: this.yaw, pitch: this.pitch, sneak };
    this.pending.push(cmd); if (this.pending.length > 90) this.pending.shift();
    this.net.send({ t: "cmds", cmds: [cmd] });
    if (y.canMove && y.state === "alive" && !y.hidden && !y.traveling) {
      const base = (y.role === "hunter" ? HUNTER_SPEED : SURVIVOR_SPEED) * y.speedMul * (sneak ? SNEAK_FACTOR : 1);
      const ox = this.me.x, oz = this.me.z;
      applyCmd(this.me, cmd, base, this.dyn, TICK_DT);
      const d = Math.hypot(this.me.x - ox, this.me.z - oz);
      if (d > 0.002 && (mx || mz)) {
        this.bobPhase += d * 2.6;
        if (!sneak) { this.stepAcc += d; if (this.stepAcc >= 1.4) { this.stepAcc = 0; this.localStep(); } }
      }
    }
  }
  private localStep() {
    const mat = surfaceMatAt(this.me.x, this.me.y, this.me.z);
    this.audio.playLocal(`step_${mat}` as SoundKind, mat === "glass" ? 0.7 : 0.35);
  }

  private loop = () => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now(); let dt = (now - this.last) / 1000; this.last = now; dt = Math.min(dt, 0.1);
    this.time += dt; this.acc += dt;
    this.frames++; this.fpsT += dt; if (this.fpsT > 0.5) { this.fps = this.frames / this.fpsT; this.frames = 0; this.fpsT = 0; }
    let n = 0; while (this.acc >= TICK_DT && n < 4) { this.simTick(); this.acc -= TICK_DT; n++; }
    this.render(dt);
    this.hudTimer -= dt;
    if (this.hudTimer <= 0) { this.hudTimer = 0.1; this.onHud?.(this.hudState()); }
  };

  private render(dt: number) {
    const s = this.snap; const reduceMotion = this.settings.reduceMotion;
    // Düzeltme ofseti sönümü
    this.offset.multiplyScalar(Math.exp(-dt * 10));
    // Uzak oyuncular
    const rt = performance.now() - 110;
    for (const r of this.remotes.values()) {
      const b = r.buf; let x = 0, y = 0, z = 0, yaw = 0;
      if (b.length) {
        let a = b[0], c = b[b.length - 1];
        for (let i = 0; i < b.length - 1; i++) if (b[i].t <= rt && b[i + 1].t >= rt) { a = b[i]; c = b[i + 1]; break; }
        const f = c.t === a.t ? 1 : Math.min(1.2, Math.max(0, (rt - a.t) / (c.t - a.t)));
        x = a.x + (c.x - a.x) * f; y = a.y + (c.y - a.y) * f; z = a.z + (c.z - a.z) * f;
        let dy = c.yaw - a.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; yaw = a.yaw + dy * Math.min(1, f);
        r.avatar.group.position.set(x, y, z); r.avatar.group.rotation.y = yaw + Math.PI;
      }
      const stale = performance.now() - r.lastSeen > 400;
      r.avatar.update(dt, stale ? "idle" : r.anim, r.speed, r.protect);
      r.avatar.group.visible = !stale && r.avatar.group.visible;
      if (stale) r.avatar.group.visible = false; else if (r.anim !== "hide") r.avatar.group.visible = true;
    }
    for (const [id, r] of this.remotes) if (performance.now() - r.lastSeen > 3000) { this.scene.remove(r.avatar.group); r.avatar.dispose(); this.remotes.delete(id); }
    // Kamera
    const you = s?.you;
    let cx = this.me.x + this.offset.x, cy = this.me.y + this.offset.y, cz = this.me.z + this.offset.z, yaw = this.yaw, pitch = this.pitch;
    if (you && (you.state === "eliminated" || you.state === "escaped") && you.spectating) {
      const r = this.remotes.get(you.spectating);
      if (r && r.buf.length) { const l = r.buf[r.buf.length - 1]; cx = l.x; cy = l.y; cz = l.z; yaw = l.yaw; pitch = 0; }
    }
    const crouch = you && (you.hidden ? 0.55 : this.key("ShiftLeft", "ShiftRight") && you.state === "alive" ? 0.82 : 1) || 1;
    this.eyeY += (EYE_HEIGHT * crouch - this.eyeY) * (1 - Math.exp(-dt * 8));
    const moving = this.pending.length > 0 && (this.key("KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight")) && this.active;
    const bob = !reduceMotion && moving && you?.canMove ? Math.sin(this.bobPhase) * 0.035 * (this.key("ShiftLeft", "ShiftRight") ? 0.5 : 1) : 0;
    this.shake = Math.max(0, this.shake - dt * 1.4);
    const sh = this.shake * 0.06;
    this.camera.position.set(cx + (Math.random() - 0.5) * sh, cy + this.eyeY + bob + (Math.random() - 0.5) * sh, cz + (Math.random() - 0.5) * sh);
    const roll = !reduceMotion && moving ? Math.sin(this.bobPhase * 0.5) * 0.004 : 0;
    this.camera.rotation.set(pitch, yaw, roll, "YXZ");
    // Pençeler
    if (this.role === "hunter") { this.lunge = Math.max(0, this.lunge - dt * 3); this.claws.position.z = -Math.sin(this.lunge * Math.PI) * 0.35; this.claws.position.y = this.lunge * 0.05 + (moving && !reduceMotion ? Math.sin(this.bobPhase * 2) * 0.01 : 0); this.claws.visible = !!you && you.state === "alive"; }
    // Tuzak ön izlemesi
    this.trapValid = null; this.trapGhost.visible = false;
    if (you && this.role === "hunter" && you.state === "alive" && you.canMove) {
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const x = this.me.x + fx * 1.4, z = this.me.z + fz * 1.4;
      const v = validateTrapSpot(x, this.me.y, z);
      const ready = you.trapCooldown <= 0 && you.trapsActive < 3;
      this.trapValid = v.ok && ready; this.trapGhost.visible = true; this.trapGhost.position.set(x, v.y, z);
      ((this.trapGhost.children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setHex(v.ok && ready ? 0x40ff60 : 0xff3a30);
    }
    // Ping sprite sönümü
    const nowMs = performance.now();
    this.pings = this.pings.filter((p) => { const live = p.until > nowMs; if (!live) { this.scene.remove(p.sprite); p.sprite.material.map?.dispose(); p.sprite.material.dispose(); } else { const d = p.sprite.position.distanceTo(this.camera.position); p.sprite.scale.set(0.35 * Math.max(3, d) * 0.4, 0.13 * Math.max(3, d) * 0.4, 1); } return live; });
    // Dünya
    const inside = insideHouse(this.camera.position.x, this.camera.position.z) || this.camera.position.y < -0.5;
    const fog = this.scene.fog as THREE.FogExp2; fog.density += ((inside ? 0.011 : 0.022) - fog.density) * Math.min(1, dt * 2);
    this.world.update(dt, this.time, this.camera.position, inside);
    this.audio.setListener(this.camera.position.x, this.camera.position.y, this.camera.position.z, yaw, pitch);
    // Körlük işareti: bilinen çıkışa doğru yumuşak ses ipucu (oyuncu konumu değil)
    if (you && you.blind > 0 && nowMs > this.landmarkAt) {
      this.landmarkAt = nowMs + 2200;
      let best = EXIT_POINTS[0], bd = 1e9;
      for (const e of EXIT_POINTS) { const d = Math.hypot(e.x - this.me.x, e.z - this.me.z); if (d < bd) { bd = d; best = e; } }
      this.audio.landmark(best.x, 1.2, best.z);
    }
    // Ekran efektleri
    const u = this.grade.uniforms; const rf = this.settings.reduceFx;
    u.time.value = this.time;
    const bl = you ? you.blind : 0;
    const target = bl > 0 ? Math.min(1, bl / 0.6) * (rf ? 0.55 : 0.94) : 0;
    u.blind.value += (target - u.blind.value) * Math.min(1, dt * 10);
    u.flash.value = !rf && bl > 4.55 ? (bl - 4.55) * 2.2 : 0;
    u.frozen.value += ((you && you.frozen > 0 ? 1 : 0) * (rf ? 0.5 : 1) - u.frozen.value) * Math.min(1, dt * 12);
    this.hurt = Math.max(0, this.hurt - dt * 0.8); u.hurt.value = this.hurt * (rf ? 0.4 : 1);
    this.hideAmt += ((you?.hidden ? 1 : 0) - this.hideAmt) * Math.min(1, dt * 5); u.hide.value = this.hideAmt * (rf ? 0.6 : 1);
    u.grain.value = rf ? 0.02 : 0.045;
    this.composer.render(dt);
  }

  dispose() {
    this.disposed = true; cancelAnimationFrame(this.raf); this.unsub();
    window.removeEventListener("keydown", this.onKeyDown); window.removeEventListener("keyup", this.onKeyUp); window.removeEventListener("blur", this.onBlur);
    document.removeEventListener("mousemove", this.onMouseMove); this.canvas.removeEventListener("mousedown", this.onMouseDown);
    document.removeEventListener("pointerlockchange", this.onLockChange); document.removeEventListener("pointerlockerror", this.onLockError);
    this.resizeObs.disconnect();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    for (const r of this.remotes.values()) r.avatar.dispose();
    this.world.dispose(); this.audio.dispose(); this.composer.dispose(); this.renderer.dispose();
  }
}
