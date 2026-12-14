// Avatar katmanı — oyun mantığından ayrıdır. Prosedürel yedek avatar + isteğe bağlı GLB (rigged) model hattı.
// GLB eklemek için: public/assets/models/manifest.json içinde "survivor"/"hunter" yolunu verin (README'ye bakın).
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import type { AnimState, Role } from "@/shared/protocol";

export interface AvatarLike {
  group: THREE.Group;
  update(dt: number, anim: AnimState, speed: number, protect: boolean): void;
  dispose(): void;
}

const JACKETS = [0x3b6ea5, 0xb5543c, 0x4f8f5a, 0xc4a23a];
const models: Partial<Record<Role, GLTF>> = {};
export const modelStatus = { survivor: false, hunter: false };

/** Manifest'te yol verilmişse GLB'yi yükler; yoksa prosedürel avatar kullanılır (konsolda 404 oluşmaz). */
export async function loadModelManifest() {
  try {
    const r = await fetch("/assets/models/manifest.json");
    if (!r.ok) return;
    const m = (await r.json()) as { survivor?: string | null; hunter?: string | null };
    const loader = new GLTFLoader();
    for (const role of ["survivor", "hunter"] as Role[]) {
      const url = m[role];
      if (!url) continue;
      try { models[role] = await loader.loadAsync(url); modelStatus[role] = true; } catch { /* yedek avatar */ }
    }
  } catch { /* manifest isteğe bağlı */ }
}

interface Pose { lArm: number; rArm: number; lLeg: number; rLeg: number; torso: number; head: number; rootY: number; lie: number; lArmZ: number; rArmZ: number }
const ZERO: Pose = { lArm: 0, rArm: 0, lLeg: 0, rLeg: 0, torso: 0, head: 0, rootY: 0, lie: 0, lArmZ: 0.08, rArmZ: -0.08 };

export class ProceduralAvatar implements AvatarLike {
  group = new THREE.Group();
  private root = new THREE.Group(); private hips = new THREE.Group(); private torso = new THREE.Group(); private head = new THREE.Group();
  private lArm = new THREE.Group(); private rArm = new THREE.Group(); private lLeg = new THREE.Group(); private rLeg = new THREE.Group();
  private mats: THREE.MeshStandardMaterial[] = [];
  private geos: THREE.BufferGeometry[] = [];
  private cur: Pose = { ...ZERO };
  private ph = Math.random() * 6;
  private fade = 1;
  private t = 0;

  constructor(private role: Role, idx: number) {
    const hunter = role === "hunter";
    const coat = new THREE.MeshStandardMaterial({ color: hunter ? 0x1a1416 : JACKETS[idx % 4], roughness: 0.9, transparent: true });
    const pants = new THREE.MeshStandardMaterial({ color: hunter ? 0x0e0d10 : 0x2b2f3a, roughness: 0.95, transparent: true });
    const skin = new THREE.MeshStandardMaterial({ color: hunter ? 0xcfc9bd : 0xd2a98c, roughness: 0.7, transparent: true });
    const eye = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff2a1a, emissiveIntensity: 2, transparent: true });
    this.mats.push(coat, pants, skin, eye);
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) => {
      const g = new THREE.BoxGeometry(w, h, d); this.geos.push(g);
      const me = new THREE.Mesh(g, m); me.position.set(x, y, z); me.castShadow = true; parent.add(me); return me;
    };
    this.group.add(this.root); this.root.add(this.hips); this.hips.position.y = 0.85;
    this.hips.add(this.torso);
    box(0.44, 0.62, 0.24, coat, 0, 0.31, 0, this.torso);
    this.torso.add(this.head); this.head.position.y = 0.66;
    const hg = new THREE.SphereGeometry(0.15, 14, 12); this.geos.push(hg);
    const hm = new THREE.Mesh(hg, skin); hm.position.y = 0.14; hm.castShadow = true; this.head.add(hm);
    if (hunter) {
      box(0.04, 0.03, 0.02, eye, -0.06, 0.17, 0.14, this.head); box(0.04, 0.03, 0.02, eye, 0.06, 0.17, 0.14, this.head);
      box(0.34, 0.1, 0.34, pants, 0, 0.3, 0, this.head); // şapka
      this.group.scale.setScalar(1.12);
    } else box(0.32, 0.07, 0.3, pants, 0, 0.28, 0, this.head);
    for (const [arm, sx] of [[this.lArm, -1], [this.rArm, 1]] as const) {
      arm.position.set(sx * 0.27, 0.56, 0); this.torso.add(arm);
      box(0.11, hunter ? 0.66 : 0.55, 0.11, coat, 0, -0.27, 0, arm);
      box(0.1, 0.1, 0.1, skin, 0, hunter ? -0.7 : -0.6, 0, arm);
    }
    for (const [leg, sx] of [[this.lLeg, -1], [this.rLeg, 1]] as const) {
      leg.position.set(sx * 0.11, 0, 0); this.hips.add(leg);
      box(0.15, 0.85, 0.16, pants, 0, -0.42, 0, leg);
    }
  }

  private target(anim: AnimState, speed: number, t: number): Pose {
    const p: Pose = { ...ZERO };
    const sw = Math.min(1.2, Math.max(0.3, speed / 3.9));
    switch (anim) {
      case "walk": p.lLeg = Math.sin(this.ph) * 0.8 * sw; p.rLeg = -p.lLeg; p.lArm = -p.lLeg * 0.7; p.rArm = -p.rLeg * 0.7; p.torso = 0.05; break;
      case "sneak": p.rootY = -0.28; p.torso = 0.4; p.head = -0.3; p.lLeg = Math.sin(this.ph) * 0.45; p.rLeg = -p.lLeg; p.lArm = -0.4; p.rArm = -0.4; break;
      case "catch": p.rArm = -1.7 + Math.sin(t * 25) * 0.2; p.lArm = -1.4; p.torso = 0.35; p.lLeg = -0.4; p.rLeg = 0.4; break;
      case "hit": p.torso = -0.45; p.lArm = -2.2; p.rArm = -2.0; p.head = 0.3; break;
      case "frozen": p.lArm = -0.6; p.rArm = 0.4; p.lLeg = 0.2; p.rLeg = -0.3; p.torso = 0.1; break;
      case "blind": p.lArm = -2.5; p.rArm = -2.5; p.lArmZ = 0.5; p.rArmZ = -0.5; p.head = 0.4; p.torso = 0.1; break;
      case "interact": p.rArm = -1.3; p.torso = 0.12; break;
      case "pickup": p.rootY = -0.35; p.torso = 0.7; p.rArm = -0.9; p.lLeg = -0.6; p.rLeg = 0.5; break;
      case "use": p.rArm = -2.2; p.torso = -0.05; break;
      case "trap": p.rootY = -0.45; p.torso = 0.8; p.lArm = -1.1; p.rArm = -1.1; p.lLeg = -0.8; p.rLeg = 0.7; break;
      case "hide": p.rootY = -0.2; p.torso = 0.4; p.lArm = -0.5; p.rArm = -0.5; break;
      case "unhide": p.torso = 0.3; p.rArm = -0.8; break;
      case "escape": p.lLeg = Math.sin(this.ph * 1.6) * 1.0; p.rLeg = -p.lLeg; p.lArm = -p.lLeg; p.rArm = -p.rLeg; p.torso = 0.25; break;
      case "down": p.lie = -1.5; p.rootY = -0.75; break;
      default: p.torso = Math.sin(t * 1.6) * 0.02; p.lArmZ = 0.1 + Math.sin(t * 1.6) * 0.02; p.rArmZ = -p.lArmZ;
    }
    return p;
  }

  update(dt: number, anim: AnimState, speed: number, protect: boolean) {
    this.t += dt;
    this.ph += dt * (anim === "sneak" ? 4 : 5 + speed * 0.9);
    const tgt = this.target(anim, speed, this.t);
    const k = 1 - Math.exp(-dt * 11);
    for (const key of Object.keys(tgt) as (keyof Pose)[]) this.cur[key] += (tgt[key] - this.cur[key]) * k;
    const c = this.cur;
    this.root.position.y = c.rootY; this.root.rotation.x = c.lie;
    this.torso.rotation.x = c.torso; this.head.rotation.x = c.head;
    this.lArm.rotation.set(c.lArm, 0, c.lArmZ); this.rArm.rotation.set(c.rArm, 0, c.rArmZ);
    this.lLeg.rotation.x = c.lLeg; this.rLeg.rotation.x = c.rLeg;
    // saydamlık: gizlenme / yeniden doğma solması
    const want = anim === "hide" ? 0.0 : anim === "respawn" || protect ? 0.55 + Math.sin(this.t * 14) * 0.25 : anim === "down" ? 0.4 : 1;
    this.fade += (want - this.fade) * (1 - Math.exp(-dt * 6));
    const frozen = anim === "frozen";
    for (const m of this.mats) {
      m.opacity = this.fade; m.opacity = Math.max(0, Math.min(1, m.opacity));
      if (m !== this.mats[3]) { m.emissive.setHex(frozen ? 0x3a78c8 : 0x000000); m.emissiveIntensity = frozen ? 0.8 : 0; }
    }
    this.group.visible = this.fade > 0.03;
  }
  dispose() { this.geos.forEach((g) => g.dispose()); this.mats.forEach((m) => m.dispose()); }
}

const CLIP_ALIASES: Record<AnimState, string[]> = {
  idle: ["idle"], walk: ["walk"], sneak: ["sneak", "crouch", "walk"], catch: ["catch", "attack"], hit: ["hit", "stunned"], frozen: ["frozen", "hit", "idle"],
  blind: ["blind", "hit", "idle"], interact: ["interact", "door"], pickup: ["pickup", "interact"], use: ["use", "interact"], trap: ["trap", "pickup"],
  hide: ["hide"], unhide: ["unhide", "hide"], respawn: ["respawn", "idle"], escape: ["escape", "walk"], down: ["down", "hit"],
};
export class GlbAvatar implements AvatarLike {
  group = new THREE.Group();
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private last: AnimState | null = null;
  constructor(gltf: GLTF) {
    const scene = SkeletonUtils.clone(gltf.scene);
    this.group.add(scene);
    scene.rotation.y = 0;
    this.mixer = new THREE.AnimationMixer(scene);
    for (const clip of gltf.animations) this.actions.set(clip.name.toLowerCase(), this.mixer.clipAction(clip));
  }
  update(dt: number, anim: AnimState, speed: number) {
    if (anim !== this.last) {
      this.last = anim;
      const name = CLIP_ALIASES[anim].find((n) => this.actions.has(n)) ?? "idle";
      const next = this.actions.get(name) ?? null;
      if (next && next !== this.current) { next.reset().fadeIn(0.2).play(); this.current?.fadeOut(0.2); this.current = next; }
    }
    if (this.current && anim === "walk") this.current.timeScale = Math.max(0.5, speed / 3.5);
    this.mixer.update(dt);
  }
  dispose() { this.mixer.stopAllAction(); }
}

export function createAvatar(role: Role, idx: number): AvatarLike {
  const m = models[role];
  return m ? new GlbAvatar(m) : new ProceduralAvatar(role, idx);
}
