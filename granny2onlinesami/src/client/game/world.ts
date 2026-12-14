// 3B dünya: ortak harita verisinden prosedürel olarak kurulur. Gerçek GLB/doku varlıkları için public/assets/ bakınız.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  CAR, DOORS, GARDEN, GLASS_PATCHES, HIDE_SPOTS, LAMPS, LEVEL_Y, OUTDOOR_ZONES, PROPS, PROP_DIMS, ROOMS, STATIC_SOLIDS, SURFACES, WINDOWS,
  type DoorDef, type Prop, type SurfMat,
} from "@/shared/map";
import type { ExitState, ItemType, Snapshot } from "@/shared/protocol";
import type { Quality } from "../settings";
import { Materials, grassBladeTexture, type TexKind } from "./textures";

const Y_AXIS = new THREE.Vector3(0, 1, 0);

function colorize(g: THREE.BufferGeometry, c: number) {
  const col = new THREE.Color(c), n = g.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b; }
  g.setAttribute("color", new THREE.BufferAttribute(arr, 3));
}
function worldBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, s: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(nor.getX(i)), az = Math.abs(nor.getZ(i));
    if (ax > 0.5) uv.setXY(i, pos.getZ(i) / s, pos.getY(i) / s);
    else if (az > 0.5) uv.setXY(i, pos.getX(i) / s, pos.getY(i) / s);
    else uv.setXY(i, pos.getX(i) / s, pos.getZ(i) / s);
  }
  return g;
}

type PK = "wood" | "cloth" | "metal" | "glow" | "glass";
class Parts {
  acc: Record<PK, THREE.BufferGeometry[]> = { wood: [], cloth: [], metal: [], glow: [], glass: [] };
  m = new THREE.Matrix4();
  at(x: number, y: number, z: number, rot = 0) { this.m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(Y_AXIS, rot), new THREE.Vector3(1, 1, 1)); }
  private push(k: PK, g: THREE.BufferGeometry, c: number) { colorize(g, c); g.applyMatrix4(this.m); this.acc[k].push(g); }
  B(k: PK, w: number, h: number, d: number, x: number, y: number, z: number, c: number) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); this.push(k, g, c); }
  C(k: PK, rt: number, rb: number, h: number, x: number, y: number, z: number, c: number, seg = 10, rx = 0, rz = 0) {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg); if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); g.translate(x, y, z); this.push(k, g, c);
  }
  S(k: PK, r: number, x: number, y: number, z: number, c: number, sy = 1) { const g = new THREE.SphereGeometry(r, 10, 8); g.scale(1, sy, 1); g.translate(x, y, z); this.push(k, g, c); }
  build(mats: Materials, shadows: boolean): THREE.Group {
    const out = new THREE.Group();
    const mk = (k: PK): THREE.Material =>
      k === "glow" ? new THREE.MeshBasicMaterial({ vertexColors: true })
        : k === "glass" ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.7 })
          : mats.get(k, { vertexColors: true });
    for (const k of Object.keys(this.acc) as PK[]) {
      if (!this.acc[k].length) continue;
      const g = mergeGeometries(this.acc[k].map((x) => (x.index ? x.toNonIndexed() : x)), false);
      if (!g) continue;
      const me = new THREE.Mesh(g, mk(k));
      me.castShadow = shadows && k !== "glow"; me.receiveShadow = true;
      out.add(me);
    }
    return out;
  }
}

function buildProp(P: Parts, p: Prop, i: number) {
  const [w, d, h] = PROP_DIMS[p.k];
  const y = LEVEL_Y[p.lv] + (p.y ?? 0);
  P.at(p.x, y, p.z, (p.rot * Math.PI) / 2);
  const hash = (i * 2654435761) >>> 0;
  switch (p.k) {
    case "bed":
      P.B("wood", w, 0.28, d, 0, 0.34, 0, 0xc8a070); P.B("cloth", w - 0.1, 0.22, d - 0.12, 0, 0.56, 0.02, 0xb4aa98);
      P.B("cloth", 0.5, 0.12, 0.35, -0.38, 0.72, -0.8, 0xddd6c6); P.B("cloth", 0.5, 0.12, 0.35, 0.38, 0.72, -0.8, 0xd0c9b8);
      P.B("cloth", w - 0.06, 0.08, 1.2, 0, 0.69, 0.35, 0x5a3434); P.B("wood", w, 0.95, 0.08, 0, 0.62, -d / 2 + 0.04, 0xa8845c);
      P.B("wood", 0.08, 0.3, 0.08, -w / 2 + 0.04, 0.15, d / 2 - 0.04, 0xa8845c); P.B("wood", 0.08, 0.3, 0.08, w / 2 - 0.04, 0.15, d / 2 - 0.04, 0xa8845c);
      break;
    case "wardrobe":
      P.B("wood", w, h, d - 0.06, 0, h / 2, -0.03, 0xb08a60); P.B("wood", w + 0.08, 0.1, d + 0.06, 0, h + 0.05, 0, 0x9a7650); P.B("wood", w + 0.04, 0.12, d + 0.02, 0, 0.06, 0, 0x7a5a3a);
      break;
    case "table": case "desk": {
      const th = h;
      P.B("wood", w, 0.07, d, 0, th - 0.035, 0, 0xb08a60);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.B("wood", 0.07, th - 0.07, 0.07, sx * (w / 2 - 0.08), (th - 0.07) / 2, sz * (d / 2 - 0.08), 0x8a6a48);
      if (p.k === "desk") { P.B("wood", 0.5, th - 0.1, d - 0.1, w / 2 - 0.3, (th - 0.1) / 2, 0, 0x9a7a54); P.B("cloth", 0.4, 0.01, 0.3, -0.3, th + 0.005, 0.1, 0xe2d9bd); P.B("glow", 0.12, 0.2, 0.12, 0.5, th + 0.1, -0.2, 0x6a4a20); }
      else { P.B("cloth", 0.2, 0.2, 0.2, 0, th + 0.1, 0, 0x5a3a2a); P.C("glow", 0.02, 0.02, 0.1, 0.3, th + 0.06, 0.1, 0xffb060, 6); }
      break;
    }
    case "chair":
      P.B("wood", 0.45, 0.05, 0.45, 0, 0.45, 0, 0xa07a50); P.B("wood", 0.45, 0.5, 0.05, 0, 0.72, -0.2, 0x8a6a48);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.B("wood", 0.04, 0.45, 0.04, sx * 0.2, 0.22, sz * 0.2, 0x7a5a3a);
      break;
    case "sofa":
      P.B("cloth", w, 0.4, d, 0, 0.2, 0, 0x6a3030); P.B("cloth", w, 0.5, 0.22, 0, 0.62, -d / 2 + 0.11, 0x5a2828);
      P.B("cloth", 0.2, 0.32, d, -w / 2 + 0.1, 0.5, 0, 0x5a2828); P.B("cloth", 0.2, 0.32, d, w / 2 - 0.1, 0.5, 0, 0x5a2828); P.B("cloth", 0.5, 0.35, 0.12, -0.5, 0.52, -0.2, 0x8a6a50);
      break;
    case "bookcase": {
      P.B("wood", w, h, 0.04, 0, h / 2, -d / 2 + 0.02, 0xa08058); P.B("wood", 0.04, h, d, -w / 2 + 0.02, h / 2, 0, 0xa08058); P.B("wood", 0.04, h, d, w / 2 - 0.02, h / 2, 0, 0xa08058);
      P.B("wood", w, 0.04, d, 0, h - 0.02, 0, 0xa08058);
      const cols = [0x6a2a2a, 0x2a4a5a, 0x4a5a2a, 0x7a5a2a, 0x3a2a4a, 0x5a4a3a];
      for (let s = 0; s < 6; s++) {
        const sy = 0.05 + s * 0.35;
        P.B("wood", w - 0.08, 0.03, d - 0.04, 0, sy, 0, 0xa08058);
        let bx = -w / 2 + 0.12;
        for (let b = 0; b < 12 && bx < w / 2 - 0.1; b++) {
          const bw = 0.06 + ((hash >> (b % 8)) % 5) * 0.012, bh = 0.2 + (((hash >> b) + s) % 4) * 0.025;
          P.B("cloth", bw, bh, d * 0.7, bx, sy + 0.015 + bh / 2, 0.02, cols[(b + s) % cols.length]); bx += bw + 0.01;
        }
      }
      break;
    }
    case "counter": P.B("wood", w, h - 0.05, d, 0, (h - 0.05) / 2, 0, 0x8a8a78); P.B("wood", w + 0.02, 0.05, d + 0.04, 0, h - 0.025, 0, 0xe0dcc8); P.B("metal", 0.5, 0.02, 0.4, -0.4, h + 0.01, 0, 0xaaaaaa); break;
    case "fridge": P.B("metal", w, h, d, 0, h / 2, 0, 0xd8dcd0); P.B("metal", 0.03, 0.5, 0.03, w / 2 - 0.08, 1.2, d / 2 + 0.02, 0x333333); P.B("metal", w - 0.02, 0.02, 0.02, 0, 1.0, d / 2 + 0.005, 0x222222); break;
    case "crate": P.B("wood", w, h, d, 0, h / 2, 0, 0xc09860); for (const yy of [0.1, 0.4, 0.7]) P.B("wood", w + 0.03, 0.07, d + 0.03, 0, yy, 0, 0x907040); break;
    case "barrel": P.C("wood", 0.33, 0.33, h, 0, h / 2, 0, 0x907048, 12); for (const yy of [0.2, 0.8]) P.C("metal", 0.345, 0.345, 0.04, 0, yy, 0, 0x555555, 12); break;
    case "metalShelf": {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.B("metal", 0.04, h, 0.04, sx * (w / 2 - 0.03), h / 2, sz * (d / 2 - 0.03), 0x9a9a9a);
      for (let s = 0; s < 4; s++) {
        const sy = 0.1 + s * 0.55;
        P.B("metal", w, 0.03, d, 0, sy, 0, 0xb8b8b8);
        if ((hash >> s) % 3 !== 0) P.B("wood", 0.3 + ((hash >> (s + 3)) % 3) * 0.1, 0.25, 0.3, -0.4 + (s % 3) * 0.4, sy + 0.14, 0, 0xb09060);
        if ((hash >> (s + 5)) % 2 === 0) P.C("glass", 0.07, 0.07, 0.22, 0.45, sy + 0.12, 0, 0x4a6a4a, 8);
      }
      break;
    }
    case "workbench":
      P.B("wood", w, 0.08, d, 0, h - 0.04, 0, 0xb09060); for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.B("wood", 0.08, h - 0.08, 0.08, sx * (w / 2 - 0.08), (h - 0.08) / 2, sz * (d / 2 - 0.08), 0x806040);
      P.B("metal", 0.2, 0.15, 0.15, w / 2 - 0.3, h + 0.08, 0, 0x6a2a1a); P.B("metal", 0.4, 0.03, 0.05, -0.3, h + 0.02, 0.1, 0x888888); P.B("wood", 0.03, 0.03, 0.3, -0.6, h + 0.02, -0.1, 0x7a3a1a);
      break;
    case "boiler": P.C("metal", 0.6, 0.6, h, 0, h / 2, 0, 0x8a8a80, 14); P.C("metal", 0.08, 0.08, 1.6, 0.4, h, 0, 0x7a4a2a, 8, Math.PI / 2); P.C("metal", 0.08, 0.08, 1.2, 0.55, h + 0.5, 0, 0x7a4a2a, 8); P.C("glow", 0.06, 0.06, 0.02, 0, 1.1, d / 2 - 0.05, 0xff5a20, 8, Math.PI / 2); break;
    case "lamp": P.C("metal", 0.02, 0.02, 1.3, 0, 0.65, 0, 0x2a2a2a, 6); P.C("metal", 0.12, 0.12, 0.03, 0, 0.02, 0, 0x2a2a2a, 10); P.C("glow", 0.1, 0.2, 0.3, 0, 1.45, 0, 0xffc880, 10); break;
    case "piano": P.B("wood", w, 0.9, d, 0, 0.55, 0, 0x4a3a30); P.B("wood", w, 0.05, d + 0.05, 0, 1.03, 0, 0x3a2a22); P.B("cloth", w - 0.1, 0.04, 0.2, 0, 0.94, d / 2 + 0.05, 0xe6e0d0); P.B("wood", w - 0.1, 0.35, 0.06, 0, 1.3, -d / 2 + 0.05, 0x3a2a22); for (const sx of [-1, 1]) P.B("wood", 0.08, 0.1, 0.08, sx * (w / 2 - 0.08), 0.05, d / 2 - 0.08, 0x2a1a12); break;
    case "bathtub": P.B("metal", w, 0.55, d, 0, 0.3, 0, 0xe4e0d0); P.B("cloth", w - 0.2, 0.02, d - 0.2, 0, 0.58, 0, 0x2a3a2a); break;
    case "sink": P.B("metal", 0.2, 0.7, 0.2, 0, 0.35, -0.1, 0xe0dccc); P.B("metal", w, 0.15, d, 0, 0.8, 0, 0xe4e0d0); P.B("metal", 0.03, 0.2, 0.03, 0, 0.98, -0.15, 0x999999); break;
    case "toilet": P.B("metal", 0.4, 0.4, 0.55, 0, 0.2, 0.05, 0xe4e0d0); P.B("metal", 0.4, 0.4, 0.18, 0, 0.6, -0.25, 0xdcd8c8); break;
    case "washer": P.B("metal", w, h, d, 0, h / 2, 0, 0xd0d0c4); P.C("glass", 0.22, 0.22, 0.04, 0, h * 0.5, d / 2 + 0.01, 0x1a2a30, 14, Math.PI / 2); break;
    case "bush": P.S("cloth", 0.6, 0, 0.5, 0, 0x2a4a2a, 0.85); P.S("cloth", 0.45, 0.4, 0.45, 0.2, 0x244024, 0.9); P.S("cloth", 0.4, -0.35, 0.4, -0.15, 0x305030, 0.9); break;
    case "stump": P.C("wood", 0.26, 0.3, 0.5, 0, 0.25, 0, 0x6a4a30, 9); break;
    case "tree": P.C("wood", 0.22, 0.38, 6, 0, 3, 0, 0x4a3828, 8); for (let k = 0; k < 3; k++) { const g = new THREE.ConeGeometry(2.3 - k * 0.5, 3, 8); g.translate(0, 3.4 + k * 1.6, 0); colorize(g, 0x16301c); g.applyMatrix4(P.m); P.acc.cloth.push(g); } break;
    case "well": P.C("metal", 0.75, 0.75, 1, 0, 0.5, 0, 0x6a6a62, 14); P.C("glass", 0.55, 0.55, 0.05, 0, 0.98, 0, 0x050a0c, 14); P.B("wood", 0.08, 1.6, 0.08, -0.7, 1.4, 0, 0x5a4028); P.B("wood", 0.08, 1.6, 0.08, 0.7, 1.4, 0, 0x5a4028); P.B("wood", 1.7, 0.08, 0.9, 0, 2.2, 0, 0x4a3420); break;
    case "cabinet": P.B("wood", w, h, d, 0, h / 2, 0, 0xa8845c); P.B("wood", 0.02, h - 0.1, 0.02, 0, h / 2, d / 2 + 0.005, 0x4a3420); P.B("metal", 0.04, 0.04, 0.04, -0.08, h * 0.55, d / 2 + 0.03, 0xaa8a40); P.B("metal", 0.04, 0.04, 0.04, 0.08, h * 0.55, d / 2 + 0.03, 0xaa8a40); break;
    case "fireplace": P.B("metal", w, h, d, 0, h / 2, 0, 0x8a8478); P.B("cloth", 0.8, 0.75, 0.06, 0, 0.45, d / 2 + 0.01, 0x080808); P.B("wood", w + 0.3, 0.08, d + 0.2, 0, h + 0.04, 0, 0x6a4a30); P.B("glow", 0.5, 0.06, 0.1, 0, 0.12, d / 2 - 0.1, 0xff4a10); break;
    case "bench": P.B("wood", w, 0.06, d, 0, h - 0.03, 0, 0xa07a50); for (const sx of [-1, 1]) P.B("wood", 0.06, h - 0.06, d - 0.04, sx * (w / 2 - 0.1), (h - 0.06) / 2, 0, 0x7a5a3a); break;
    case "rug": P.B("cloth", w, 0.02, d, 0, 0.012, 0, [0x7a3030, 0x4a5a30, 0x4a3a6a, 0x6a5030][hash % 4]); P.B("cloth", w - 0.3, 0.025, d - 0.3, 0, 0.014, 0, 0x5a4a38); break;
    default: break;
  }
}

function buildCar(mats: Materials): THREE.Group {
  const P = new Parts(); P.at(0, 0, 0);
  P.B("metal", 2.0, 0.55, 4.2, 0, 0.6, 0, 0x4a7070); P.B("metal", 1.7, 0.55, 2.0, 0, 1.15, -0.3, 0x426464);
  P.B("glass", 1.6, 0.4, 0.04, 0, 1.18, 0.72, 0x0a1214); P.B("glass", 1.6, 0.4, 0.04, 0, 1.18, -1.32, 0x0a1214);
  P.B("glass", 0.04, 0.38, 1.7, 0.86, 1.18, -0.3, 0x0a1214); P.B("glass", 0.04, 0.38, 1.7, -0.86, 1.18, -0.3, 0x0a1214);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.C("metal", 0.36, 0.36, 0.25, sx * 0.95, 0.36, sz * 1.35, 0x1a1a1a, 14, 0, Math.PI / 2);
  P.B("glow", 0.35, 0.18, 0.05, -0.65, 0.75, 2.11, 0xfff0c0); P.B("glow", 0.35, 0.18, 0.05, 0.65, 0.75, 2.11, 0xfff0c0);
  P.B("glow", 0.3, 0.14, 0.05, -0.7, 0.8, -2.11, 0x6a0a0a); P.B("glow", 0.3, 0.14, 0.05, 0.7, 0.8, -2.11, 0x6a0a0a);
  const g = P.build(mats, true);
  return g;
}

const ITEM_COL: Record<ItemType, number> = { frontKey: 0xe0b040, boltCutters: 0xd03a2a, carKey: 0x9aa0a8, fuelCan: 0xd8482a, freeze: 0x6ac8ff, flash: 0xfff2a0 };
function buildItem(type: ItemType): THREE.Group {
  const g = new THREE.Group();
  const std = (c: number, e = 0, m = 0.4) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: m, emissive: e, emissiveIntensity: e ? 1.4 : 0 });
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, rx = 0, rz = 0) => { const me = new THREE.Mesh(geo, m); me.position.set(x, y, z); me.rotation.set(rx, 0, rz); me.castShadow = true; g.add(me); return me; };
  switch (type) {
    case "frontKey": add(new THREE.TorusGeometry(0.07, 0.02, 8, 14), std(0xe0b040, 0x302000, 0.8), 0, 0.12, 0); add(new THREE.BoxGeometry(0.03, 0.2, 0.03), std(0xe0b040, 0, 0.8), 0, 0, 0); add(new THREE.BoxGeometry(0.08, 0.03, 0.03), std(0xe0b040, 0, 0.8), 0.04, -0.08, 0); break;
    case "boltCutters": add(new THREE.BoxGeometry(0.06, 0.06, 0.6), std(0xb03020), 0.06, 0, 0, 0, 0.0); add(new THREE.BoxGeometry(0.06, 0.06, 0.6), std(0xb03020), -0.06, 0, 0); add(new THREE.BoxGeometry(0.2, 0.08, 0.1), std(0x555a60, 0, 0.9), 0, 0, -0.3); break;
    case "carKey": add(new THREE.BoxGeometry(0.1, 0.03, 0.16), std(0x1a1a1c, 0, 0.1), 0, 0, 0); add(new THREE.BoxGeometry(0.03, 0.02, 0.16), std(0xaaaaaa, 0, 0.9), 0, 0, -0.14); add(new THREE.BoxGeometry(0.03, 0.04, 0.03), std(0xc03030, 0x300000), 0, 0.02, 0.02); break;
    case "fuelCan": add(new THREE.BoxGeometry(0.34, 0.42, 0.14), std(0xc83a22), 0, 0.2, 0); add(new THREE.CylinderGeometry(0.03, 0.03, 0.1, 8), std(0xe0c020), 0.1, 0.46, 0); add(new THREE.BoxGeometry(0.1, 0.03, 0.03), std(0x222222), -0.08, 0.44, 0); break;
    case "freeze": add(new THREE.OctahedronGeometry(0.14), std(0x6ac8ff, 0x2a80c0, 0.2), 0, 0.15, 0); break;
    case "flash": add(new THREE.SphereGeometry(0.1, 12, 10), std(0xfff2a0, 0xffd040, 0.1), 0, 0.12, 0); add(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 10), std(0x333333), 0, 0.0, 0); break;
  }
  return g;
}

function buildTrap(): THREE.Group {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x5a4a40, roughness: 0.5, metalness: 0.8 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 6, 20), metal); ring.rotation.x = Math.PI / 2; ring.position.y = 0.05; g.add(ring);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.14, 4), metal);
    tooth.position.set(Math.cos(a) * 0.27, 0.12, Math.sin(a) * 0.27); g.add(tooth);
  }
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 10), new THREE.MeshStandardMaterial({ color: 0x8a2a1a, roughness: 0.6, metalness: 0.4 })); plate.position.y = 0.03; g.add(plate);
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 6), new THREE.MeshBasicMaterial({ color: 0xff2010 })); led.position.y = 0.09; led.name = "led"; g.add(led);
  return g;
}

interface DoorVis { pivot: THREE.Group; def: DoorDef; angle: number; target: number; lift?: THREE.Object3D }
interface LampVis { x: number; y: number; z: number; color: THREE.Color; intensity: number; flicker: boolean; seed: number }

export class World {
  group = new THREE.Group();
  mats: Materials;
  doorVis = new Map<string, DoorVis>();
  items = new Map<string, { obj: THREE.Object3D; base: number; ph: number }>();
  traps = new Map<string, { obj: THREE.Object3D; born: number }>();
  hideDoors = new Map<string, { l: THREE.Group; r: THREE.Group; open: number; target: number }>();
  private lamps: LampVis[] = [];
  pool: THREE.PointLight[] = [];
  private poolTimer = 0;
  car!: THREE.Group; private carBase = new THREE.Vector3(CAR.x, 0, CAR.z);
  private chain = new THREE.Group();
  private exits: ExitState | null = null; private carTime = 0;
  private rain!: THREE.LineSegments; private rainPos!: Float32Array;
  private dust!: THREE.Points;
  sun!: THREE.DirectionalLight;
  private glowTex: THREE.Texture;
  private glowMats = new Map<number, THREE.SpriteMaterial>();
  private shadows: boolean;

  constructor(public scene: THREE.Scene, public quality: Quality, maxAniso: number) {
    this.mats = new Materials(quality, maxAniso);
    void this.mats.loadOverrides();
    this.shadows = quality !== "low";
    this.glowTex = (() => {
      const c = document.createElement("canvas"); c.width = c.height = 64;
      const g = c.getContext("2d")!; const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.3, "rgba(255,255,255,0.35)"); gr.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c);
    })();
    scene.add(this.group);
    this.buildStructure();
    this.buildProps();
    this.buildDoors();
    this.buildOutdoors();
    this.buildLights();
    this.buildWeather();
    this.car = buildCar(this.mats); this.car.position.copy(this.carBase); this.group.add(this.car);
    this.buildChain();
  }

  private buildStructure() {
    const M = this.mats;
    const batches = new Map<TexKind, THREE.BufferGeometry[]>();
    const add = (k: TexKind, g: THREE.BufferGeometry) => { const l = batches.get(k); if (l) l.push(g); else batches.set(k, [g]); };
    // Duvarlar
    for (const b of STATIC_SOLIDS) {
      if (b.kind !== "wall" && b.kind !== "rail") continue;
      if (b.kind === "rail") { add("wood", worldBox(b.x0, b.y0, b.z0, b.x1, Math.min(b.y1, b.y0 + 1.1), b.z1, 2)); continue; }
      const k: TexKind = b.ext ? "boards" : b.y0 < -1 ? "concrete" : b.y0 > 6 ? "plaster" : "wallpaper";
      add(k, worldBox(b.x0, b.y0, b.z0, b.x1, b.y1, b.z1, k === "wallpaper" ? 2.5 : 3));
    }
    // Üst duvar uzantıları (çatı katı merdiven boşluğu)
    add("wallpaper", worldBox(19.5, 6.6, 7.9, 23.5, 8.9, 8.1, 2.5)); add("wallpaper", worldBox(19.4, 6.4, 8.2, 19.6, 8.9, 10, 2.5));
    // Zeminler
    const matKind: Record<SurfMat, TexKind> = { wood: "wood", tile: "tile", concrete: "concrete", carpet: "carpet", grass: "grass", gravel: "gravel", soil: "soil", glass: "concrete" };
    for (const r of ROOMS) {
      if (r.level === "garden") { add("wood", worldBox(r.x0, -0.08, r.z0, r.x1, 0, r.z1, 2)); continue; }
      const y = LEVEL_Y[r.level];
      add(matKind[r.mat], worldBox(r.x0, y - 0.08, r.z0, r.x1, y, r.z1, 2.2));
    }
    add("concrete", worldBox(11, -3.28, 13, 13, -3.2, 20, 2));
    // Tavan / döşeme plakaları (alttan sıva)
    const slab = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, k: TexKind = "plaster") => add(k, worldBox(x0, y0, z0, x1, y1, z1, 3));
    slab(0, 0, 30, 1.8, 3.1, 3.4); slab(1.8, 1.8, 30, 9, 3.1, 3.4); slab(0, 9, 30, 13, 3.1, 3.4);
    slab(0, 0, 30, 13, -0.3, -0.08); slab(0, 13, 11, 22, -0.3, -0.08); slab(13, 13, 30, 22, -0.3, -0.08); slab(11, 20, 13, 22, -0.3, -0.08);
    slab(23.5, 0, 30, 13, 6.5, 6.8);
    // Çatılar
    const roof = (x0: number, z0: number, x1: number, z1: number, y0: number, y1: number) => add("roof", worldBox(x0, y0, z0, x1, y1, z1, 3));
    roof(-0.3, -0.3, 19.5, 13.3, 6.6, 6.9); roof(19.5, -0.3, 23.5, 8.2, 6.6, 6.9); roof(19.5, 10, 23.5, 13.3, 6.6, 6.9); roof(19.5, 8.2, 23.5, 10, 8.9, 9.2);
    roof(-0.3, 13, 30.3, 22.3, 6.6, 6.9); roof(23.5, -0.3, 30.3, 13.3, 10, 10.3); roof(5, 2, 6.4, 3.2, 6.9, 9.6);
    // Merdivenler
    for (const s of SURFACES) {
      if (!s.ramp) continue;
      const n = 16, k: TexKind = s.id === "stairBase" ? "concrete" : "wood";
      for (let i = 0; i < n; i++) {
        const t0 = i / n, t1 = (i + 1) / n;
        const h0 = s.h0 + (s.h1 - s.h0) * t0, h1 = s.h0 + (s.h1 - s.h0) * t1;
        const top = Math.max(h0, h1), bot = Math.min(s.h0, s.h1) - 0.05;
        if (s.ramp === "z") add(k, worldBox(s.x0, bot, s.z0 + (s.z1 - s.z0) * t0, s.x1, top, s.z0 + (s.z1 - s.z0) * t1, 1.5));
        else add(k, worldBox(s.x0 + (s.x1 - s.x0) * t0, bot, s.z0, s.x0 + (s.x1 - s.x0) * t1, top, s.z1, 1.5));
      }
    }
    for (const [k, geos] of batches) {
      const g = mergeGeometries(geos, false); if (!g) continue;
      const me = new THREE.Mesh(g, M.get(k)); me.castShadow = this.shadows && k !== "grass"; me.receiveShadow = true; this.group.add(me);
    }
    // Pencereler (ay ışığı hissi veren soluk paneller + çerçeve)
    const winGeos: THREE.BufferGeometry[] = [], frameGeos: THREE.BufferGeometry[] = [];
    for (const w of WINDOWS) {
      const yy = w.y + 0.5;
      for (const side of [-1, 1]) {
        const pane = new THREE.PlaneGeometry(w.w, 1.2), top = new THREE.BoxGeometry(w.w + 0.12, 0.06, 0.04), sill = new THREE.BoxGeometry(w.w + 0.16, 0.05, 0.07), cross = new THREE.BoxGeometry(0.04, 1.2, 0.04);
        const geos = [top, sill, cross];
        if (w.axis === "z") {
          if (side < 0) pane.rotateY(Math.PI);
          pane.translate(w.x, yy, w.z + side * 0.105);
          top.translate(w.x, yy + 0.6, w.z + side * 0.108); sill.translate(w.x, yy - 0.6, w.z + side * 0.11); cross.translate(w.x, yy, w.z + side * 0.108);
        } else {
          pane.rotateY(side > 0 ? Math.PI / 2 : -Math.PI / 2); pane.translate(w.x + side * 0.105, yy, w.z);
          for (const g of geos) g.rotateY(Math.PI / 2);
          top.translate(w.x + side * 0.108, yy + 0.6, w.z); sill.translate(w.x + side * 0.11, yy - 0.6, w.z); cross.translate(w.x + side * 0.108, yy, w.z);
        }
        colorize(pane, 0x3a5578); winGeos.push(pane);
        for (const g of geos) { colorize(g, 0x1a1410); frameGeos.push(g); }
      }
    }
    const wg = mergeGeometries(winGeos.map((g) => g.toNonIndexed()), false);
    if (wg) { const m = new THREE.Mesh(wg, new THREE.MeshBasicMaterial({ vertexColors: true, fog: true })); this.group.add(m); }
    const fg = mergeGeometries(frameGeos.map((g) => g.toNonIndexed()), false);
    if (fg) { const m = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })); m.castShadow = false; this.group.add(m); }
  }

  private buildProps() {
    const P = new Parts();
    PROPS.forEach((p, i) => { if (p.k !== "car") buildProp(P, p, i); });
    // Duvar fotoğrafları (çevresel hikâye anlatımı)
    const frames: [number, number, number, number][] = [
      [12, 1.9, 0.14, 0], [18, 1.9, 0.14, 0], [7.5, 1.9, 0.14, 0], [22, 1.9, 21.86, 2], [29.86, 1.8, 19, 3], [15, 2.0, 13.14, 0], [11.14, 1.9, 16.5, 1],
      [4, 5.4, 0.14, 0], [14, 5.4, 0.14, 0], [24, 5.4, 0.14, 0], [8, 5.4, 12.86, 2], [14, 5.4, 8.14, 0], [4.5, 1.9, 9.14, 0], [21.5, -1.5, 9.14, 0], [5, -1.6, 0.14, 0],
    ];
    frames.forEach(([x, y, z, r], i) => {
      P.at(x, y, z, (r * Math.PI) / 2);
      P.B("wood", 0.6, 0.45, 0.04, 0, 0, 0, 0x5a3a20); P.B("cloth", 0.5, 0.35, 0.02, 0, 0, 0.015, [0xcdbf9f, 0xb8a888, 0x9a9078][i % 3]);
    });
    // Lamba gövdeleri
    P.at(0, 0, 0);
    for (const l of LAMPS) { P.C("metal", 0.03, 0.03, 0.25, l.x, l.y - 0.12, l.z, 0x2a2a2a, 6); P.S("glow", 0.1, l.x, l.y - 0.28, l.z, l.color); }
    // Kırık cam parçaları
    for (const gp of GLASS_PATCHES) {
      const y = LEVEL_Y[gp.lv] + 0.015;
      for (let i = 0; i < 26; i++) {
        const a = (i * 2.399) % (Math.PI * 2), r = Math.sqrt((i + 1) / 26) * gp.r;
        const g = new THREE.TetrahedronGeometry(0.035 + (i % 4) * 0.012); g.scale(1, 0.15, 1); g.rotateY(i); g.translate(gp.x + Math.cos(a) * r, y, gp.z + Math.sin(a) * r);
        P.at(0, 0, 0); colorize(g, 0xbfd8e0); P.acc.glass.push(g);
      }
    }
    this.group.add(P.build(this.mats, this.shadows));
    // Gardrop kapıları (animasyonlu saklanma noktaları)
    const wood = this.mats.get("wood");
    PROPS.filter((p) => p.hide && p.k === "wardrobe").forEach((p) => {
      const idx = PROPS.filter((q) => q.hide).indexOf(p);
      const spot = HIDE_SPOTS[idx];
      const [w, d, h] = PROP_DIMS.wardrobe;
      const root = new THREE.Group(); root.position.set(p.x, LEVEL_Y[p.lv], p.z); root.rotation.y = (p.rot * Math.PI) / 2; this.group.add(root);
      const mk = (sx: number) => {
        const piv = new THREE.Group(); piv.position.set(sx * (w / 2 - 0.02), 0, d / 2 - 0.02);
        const leaf = new THREE.Mesh(new THREE.BoxGeometry(w / 2 - 0.03, h - 0.12, 0.04), wood); leaf.position.set(-sx * (w / 4 - 0.015), h / 2, 0); leaf.castShadow = this.shadows; leaf.receiveShadow = true;
        const knob = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 6), new THREE.MeshStandardMaterial({ color: 0xaa8a40, metalness: 0.8, roughness: 0.4 })); knob.position.set(-sx * 0.08, h * 0.5, 0.04);
        piv.add(leaf, knob); root.add(piv); return piv;
      };
      const l = mk(-1), r = mk(1);
      this.hideDoors.set(spot.id, { l, r, open: 0, target: 0 });
    });
  }

  private buildDoors() {
    const wood = this.mats.get("wood");
    for (const d of DOORS) {
      if (d.kind === "garage") {
        const door = new THREE.Mesh(worldBox(-d.w / 2, 0, -0.06, d.w / 2, 3.0, 0.06, 1.2), this.mats.get("metal"));
        door.position.set(d.p, 0, d.c); door.castShadow = this.shadows; this.group.add(door);
        this.doorVis.set(d.id, { pivot: new THREE.Group(), def: d, angle: 0, target: 0, lift: door });
        continue;
      }
      const w = d.w - 0.04, h = d.kind === "front" ? 2.6 : 2.35;
      const pivot = new THREE.Group();
      const hingeCoord = d.p - d.hinge * (d.w / 2 - 0.02);
      if (d.axis === "x") pivot.position.set(d.c, d.y, hingeCoord); else pivot.position.set(hingeCoord, d.y, d.c);
      const leafGeo = d.axis === "x" ? new THREE.BoxGeometry(0.07, h, w) : new THREE.BoxGeometry(w, h, 0.07);
      const leaf = new THREE.Mesh(leafGeo, d.kind === "front" ? this.mats.get("boards") : wood);
      if (d.axis === "x") leaf.position.set(0, h / 2, d.hinge * w / 2); else leaf.position.set(d.hinge * w / 2, h / 2, 0);
      leaf.castShadow = this.shadows; leaf.receiveShadow = true; pivot.add(leaf);
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshStandardMaterial({ color: 0xaa8a40, metalness: 0.8, roughness: 0.4 }));
      if (d.axis === "x") knob.position.set(0.06, 1.0, d.hinge * (w - 0.15)); else knob.position.set(d.hinge * (w - 0.15), 1.0, 0.06);
      pivot.add(knob);
      this.group.add(pivot);
      this.doorVis.set(d.id, { pivot, def: d, angle: 0, target: 0 });
    }
  }

  private buildChain() {
    const mat = new THREE.MeshStandardMaterial({ color: 0x6a6a6a, metalness: 0.9, roughness: 0.4 });
    for (let i = 0; i < 12; i++) {
      const link = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.016, 6, 10), mat);
      link.position.set(15 - 0.8 + i * 0.145, 1.1 + Math.sin(i * 0.8) * 0.06, 21.86); link.rotation.y = i % 2 ? Math.PI / 2 : 0; this.chain.add(link);
    }
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.07), new THREE.MeshStandardMaterial({ color: 0xaa8a30, metalness: 0.9, roughness: 0.35 }));
    lock.position.set(15, 1.0, 21.84); this.chain.add(lock);
    this.group.add(this.chain);
  }

  private buildOutdoors() {
    const M = this.mats;
    const ground = (x0: number, z0: number, x1: number, z1: number, kind: TexKind, y: number, s = 4) => {
      const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, y, (z0 + z1) / 2);
      const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0) / s, uv.getY(i) * (z1 - z0) / s);
      const me = new THREE.Mesh(g, M.get(kind)); me.receiveShadow = true; this.group.add(me);
    };
    ground(GARDEN.x0 - 40, GARDEN.z0 - 40, GARDEN.x1 + 40, GARDEN.z0, "grass", -0.03); ground(GARDEN.x0 - 40, GARDEN.z1, GARDEN.x1 + 40, GARDEN.z1 + 40, "grass", -0.03);
    ground(GARDEN.x0 - 40, GARDEN.z0, GARDEN.x0, GARDEN.z1, "grass", -0.03); ground(GARDEN.x1, GARDEN.z0, GARDEN.x1 + 40, GARDEN.z1, "grass", -0.03);
    ground(GARDEN.x0, GARDEN.z0, GARDEN.x1, 0, "grass", -0.03); ground(GARDEN.x0, 22, GARDEN.x1, GARDEN.z1, "grass", -0.03);
    ground(GARDEN.x0, 0, 0, 22, "grass", -0.03); ground(30, 0, GARDEN.x1, 22, "grass", -0.03);
    for (const z of OUTDOOR_ZONES) ground(z.x0, z.z0, z.x1, z.z1, z.mat === "gravel" ? "gravel" : "soil", -0.015, 3);
    // Su birikintileri (ıslak zemin)
    const puddle = new THREE.MeshStandardMaterial({ color: 0x0a1018, roughness: 0.05, metalness: 0.3 });
    for (const [x, z, r] of [[20, 26, 1.4], [26, 29, 1.1], [-10, 21, 1.0], [38, 7, 0.9], [14.8, 30, 0.8]] as const) {
      const p = new THREE.Mesh(new THREE.CircleGeometry(r, 16), puddle); p.rotation.x = -Math.PI / 2; p.position.set(x, -0.005, z); this.group.add(p);
    }
    // Uzun otlar
    const n = this.quality === "low" ? 120 : this.quality === "medium" ? 320 : 600;
    const blade = new THREE.PlaneGeometry(1.0, 0.9); blade.translate(0, 0.45, 0);
    const b2 = blade.clone(); b2.rotateY(Math.PI / 2);
    const bg = mergeGeometries([blade, b2], false)!;
    const gm = new THREE.MeshStandardMaterial({ map: grassBladeTexture(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 });
    const grass = new THREE.InstancedMesh(bg, gm, n); const dm = new THREE.Object3D();
    let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    let placed = 0;
    while (placed < n) {
      const x = GARDEN.x0 + 1 + rnd() * (GARDEN.x1 - GARDEN.x0 - 2), z = GARDEN.z0 + 1 + rnd() * (GARDEN.z1 - GARDEN.z0 - 2);
      if (x > -1.5 && x < 31.5 && z > -1.5 && z < 23.5) continue;
      if (OUTDOOR_ZONES.some((o) => o.mat === "gravel" && x > o.x0 - 0.5 && x < o.x1 + 0.5 && z > o.z0 - 0.5 && z < o.z1 + 0.5)) continue;
      dm.position.set(x, 0, z); dm.rotation.y = rnd() * 6; dm.scale.setScalar(0.8 + rnd() * 1.1); dm.updateMatrix(); grass.setMatrixAt(placed++, dm.matrix);
    }
    this.group.add(grass);
    // Orman sınırı (instancing)
    const count = this.quality === "low" ? 140 : this.quality === "medium" ? 280 : 450;
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.4, 8, 6), M.get("boards"), count);
    const fol = new THREE.MeshStandardMaterial({ color: 0x0f2415, roughness: 1 });
    const cone1 = new THREE.InstancedMesh(new THREE.ConeGeometry(2.6, 6, 7), fol, count), cone2 = new THREE.InstancedMesh(new THREE.ConeGeometry(2.0, 5, 7), fol, count);
    for (let i = 0; i < count; i++) {
      let x = 0, z = 0;
      if (i < 90) { // sıkı sınır sırası
        const t = i / 90, per = 2 * ((GARDEN.x1 - GARDEN.x0 + 6) + (GARDEN.z1 - GARDEN.z0 + 6)); let d = t * per;
        const w = GARDEN.x1 - GARDEN.x0 + 6, hh = GARDEN.z1 - GARDEN.z0 + 6;
        if (d < w) { x = GARDEN.x0 - 3 + d; z = GARDEN.z0 - 3; } else if ((d -= w) < hh) { x = GARDEN.x1 + 3; z = GARDEN.z0 - 3 + d; } else if ((d -= hh) < w) { x = GARDEN.x1 + 3 - d; z = GARDEN.z1 + 3; } else { d -= w; x = GARDEN.x0 - 3; z = GARDEN.z1 + 3 - d; }
        x += (rnd() - 0.5) * 2; z += (rnd() - 0.5) * 2;
      } else {
        const a = rnd() * Math.PI * 2, r = 42 + rnd() * 50; x = 15 + Math.cos(a) * r * 1.15; z = 11 + Math.sin(a) * r;
        if (x > GARDEN.x0 - 2 && x < GARDEN.x1 + 2 && z > GARDEN.z0 - 2 && z < GARDEN.z1 + 2) { x += x > 15 ? 25 : -25; }
      }
      const s = 0.8 + rnd() * 0.9;
      dm.position.set(x, 4 * s, z); dm.rotation.set(0, rnd() * 6, 0); dm.scale.set(s, s, s); dm.updateMatrix(); trunk.setMatrixAt(i, dm.matrix);
      dm.position.set(x, 8 * s, z); dm.updateMatrix(); cone1.setMatrixAt(i, dm.matrix);
      dm.position.set(x, 11.5 * s, z); dm.updateMatrix(); cone2.setMatrixAt(i, dm.matrix);
    }
    trunk.frustumCulled = cone1.frustumCulled = cone2.frustumCulled = true;
    this.group.add(trunk, cone1, cone2);
    // Ay
    const moon = new THREE.Mesh(new THREE.SphereGeometry(5, 20, 14), new THREE.MeshBasicMaterial({ color: 0xdde8ff, fog: false }));
    moon.position.set(-70, 85, -110); this.group.add(moon);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: 0x8fb0ff, transparent: true, opacity: 0.55, fog: false, depthWrite: false }));
    halo.scale.set(70, 70, 1); halo.position.copy(moon.position); this.group.add(halo);
  }

  private buildLights() {
    const sun = new THREE.DirectionalLight(0x8aa6e8, 1.15);
    sun.position.set(-30, 55, -30); sun.target.position.set(15, 0, 11);
    if (this.shadows) {
      sun.castShadow = true; const s = sun.shadow; s.mapSize.set(this.quality === "high" ? 2048 : 1024, this.quality === "high" ? 2048 : 1024);
      const c = s.camera; c.left = -50; c.right = 50; c.top = 45; c.bottom = -45; c.near = 5; c.far = 160; s.bias = -0.0005; s.normalBias = 0.04;
    }
    this.sun = sun; this.group.add(sun, sun.target);
    this.group.add(new THREE.HemisphereLight(0x3a4c70, 0x15130f, 0.9));
    const n = this.quality === "low" ? 3 : this.quality === "medium" ? 5 : 7;
    for (let i = 0; i < n; i++) { const l = new THREE.PointLight(0xffc880, 0, 15, 2); this.pool.push(l); this.group.add(l); }
    this.lamps = LAMPS.filter((l) => l.intensity > 0).map((l, i) => ({ x: l.x, y: l.y - 0.3, z: l.z, color: new THREE.Color(l.color), intensity: l.intensity, flicker: l.flicker, seed: i * 1.7 }));
    this.lamps.push({ x: 15, y: 2.7, z: 23, color: new THREE.Color(0xffd9a0), intensity: 0.7, flicker: true, seed: 99 });
  }

  private buildWeather() {
    const n = this.quality === "low" ? 500 : this.quality === "medium" ? 1400 : 2800;
    this.rainPos = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) { const x = (Math.random() - 0.5) * 36, z = (Math.random() - 0.5) * 36, y = Math.random() * 20; this.rainPos.set([x, y, z, x - 0.04, y - 0.7, z], i * 6); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(this.rainPos, 3));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x9fb4d0, transparent: true, opacity: 0.32, depthWrite: false }));
    this.rain.frustumCulled = false; this.group.add(this.rain);
    const dn = 90, dp = new Float32Array(dn * 3);
    for (let i = 0; i < dn; i++) dp.set([(Math.random() - 0.5) * 14, Math.random() * 3, (Math.random() - 0.5) * 14], i * 3);
    const dg = new THREE.BufferGeometry(); dg.setAttribute("position", new THREE.BufferAttribute(dp, 3));
    this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xffe2b0, size: 0.035, transparent: true, opacity: 0.5, depthWrite: false }));
    this.dust.frustumCulled = false; this.group.add(this.dust);
  }

  // ---------- anlık görüntüyü uygula ----------
  applySnapshot(s: Snapshot, now: number) {
    for (const d of s.doors) {
      const v = this.doorVis.get(d.id); if (!v) continue;
      v.target = d.open ? (v.lift ? 1 : v.def.hinge * 1.75) : 0;
    }
    const seen = new Set<string>();
    for (const it of s.items) {
      seen.add(it.id);
      if (!this.items.has(it.id)) {
        const obj = new THREE.Group(); obj.add(buildItem(it.type));
        const sp = new THREE.Sprite(this.glowMat(ITEM_COL[it.type])); sp.scale.set(0.8, 0.8, 1); sp.position.y = 0.15; obj.add(sp);
        obj.position.set(it.x, it.y, it.z); this.group.add(obj); this.items.set(it.id, { obj, base: it.y, ph: Math.random() * 6 });
      }
    }
    for (const [id, v] of this.items) if (!seen.has(id)) { this.group.remove(v.obj); this.items.delete(id); }
    const ts = new Set<string>();
    for (const t of s.traps) {
      ts.add(t.id);
      if (!this.traps.has(t.id)) { const obj = buildTrap(); obj.position.set(t.x, t.y, t.z); this.group.add(obj); this.traps.set(t.id, { obj, born: now }); }
    }
    for (const [id, v] of this.traps) if (!ts.has(id)) { this.group.remove(v.obj); this.traps.delete(id); }
    const prev = this.exits; this.exits = s.exits;
    if (prev && !prev.carGone && s.exits.carGone) this.carTime = 0.001;
    this.chain.visible = s.exits.chained;
    for (const [id, h] of this.hideDoors) h.target = s.hideOcc.includes(id) ? 0.12 : 0;
  }
  private glowMat(c: number) {
    let m = this.glowMats.get(c);
    if (!m) { m = new THREE.SpriteMaterial({ map: this.glowTex, color: c, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }); this.glowMats.set(c, m); }
    return m;
  }
  openHideDoor(id: string, ms = 900) { const h = this.hideDoors.get(id); if (h) { h.target = 1.5; setTimeout(() => { h.target = 0; }, ms); } }

  update(dt: number, time: number, cam: THREE.Vector3, inside: boolean) {
    const k = 1 - Math.exp(-dt * 7);
    for (const v of this.doorVis.values()) {
      v.angle += (v.target - v.angle) * k;
      if (v.lift) v.lift.position.y = v.angle * 2.85; else v.pivot.rotation.y = v.angle;
    }
    for (const h of this.hideDoors.values()) { h.open += (h.target - h.open) * k; h.l.rotation.y = -h.open; h.r.rotation.y = h.open; }
    for (const v of this.items.values()) { v.obj.position.y = v.base + 0.13 + Math.sin(time * 2 + v.ph) * 0.04; v.obj.rotation.y = time * 0.8 + v.ph; }
    for (const t of this.traps.values()) {
      const led = t.obj.getObjectByName("led") as THREE.Mesh | undefined;
      if (led) (led.material as THREE.MeshBasicMaterial).color.setHex(Math.sin(time * 5) > 0.6 ? 0xff3020 : 0x300804);
      const sc = Math.min(1, (time - t.born) * 4 + 0.2); t.obj.scale.setScalar(sc);
    }
    // Araba
    if (this.exits) {
      if (this.exits.carStarted && !this.exits.carGone) { this.car.position.y = Math.sin(time * 60) * 0.006; this.car.position.x = this.carBase.x + Math.sin(time * 47) * 0.004; }
      if (this.carTime > 0) { this.carTime += dt; const e = Math.min(1, this.carTime / 3.2); this.car.position.z = this.carBase.z + e * e * 20; }
    }
    // Zincir sallanması
    if (this.chain.visible) this.chain.children.forEach((c, i) => { c.position.y += Math.sin(time * 2 + i) * 0.0003; });
    // Lamba havuzu
    this.poolTimer -= dt;
    if (this.poolTimer <= 0) {
      this.poolTimer = 0.2;
      const scored = this.lamps.map((l) => ({ l, s: Math.hypot(l.x - cam.x, l.z - cam.z) + Math.abs(l.y - 2.8 - cam.y) * 5 })).sort((a, b) => a.s - b.s);
      this.pool.forEach((p, i) => { const c = scored[i]; if (c && c.s < 40) { p.userData.lamp = c.l; p.position.set(c.l.x, c.l.y, c.l.z); p.color.copy(c.l.color); } else p.userData.lamp = null; });
    }
    for (const p of this.pool) {
      const l = p.userData.lamp as LampVis | null;
      if (!l) { p.intensity = 0; continue; }
      let f = 1;
      if (l.flicker) { const ph = Math.sin(time * 2.1 + l.seed) + Math.sin(time * 0.7 + l.seed * 3); f = ph > 1.45 ? 0.12 + 0.3 * Math.abs(Math.sin(time * 40)) : 0.92 + 0.08 * Math.sin(time * 31 + l.seed); }
      p.intensity = 26 * l.intensity * f;
    }
    // Yağmur & toz
    this.rain.visible = !inside; this.dust.visible = inside;
    if (!inside) {
      const a = this.rainPos, n = a.length / 6;
      for (let i = 0; i < n; i++) {
        const o = i * 6; let y = a[o + 1] - 24 * dt;
        if (y < cam.y - 4) { a[o] = cam.x + (Math.random() - 0.5) * 36; a[o + 2] = cam.z + (Math.random() - 0.5) * 36; y = cam.y + 14 + Math.random() * 4; }
        a[o + 1] = y; a[o + 3] = a[o] - 0.05; a[o + 4] = y - 0.7; a[o + 5] = a[o + 2];
      }
      (this.rain.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    } else { this.dust.position.set(cam.x, cam.y - 1.2, cam.z); this.dust.rotation.y = time * 0.02; }
  }
  dispose() { this.scene.remove(this.group); this.mats.dispose(); this.group.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); }); }
}
