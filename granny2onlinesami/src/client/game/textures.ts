// Prosedürel PBR doku üretimi: renk + yükseklik (bump) + pürüzlülük haritası. Gerçek dokular için public/assets/textures/ bakınız.
import * as THREE from "three";
import type { Quality } from "../settings";

export type TexKind = "wood" | "wallpaper" | "plaster" | "concrete" | "boards" | "tile" | "carpet" | "grass" | "gravel" | "soil" | "metal" | "cloth" | "roof";
const SIZES: Record<Quality, number> = { low: 256, medium: 512, high: 768 };

function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** Döşenebilir fraktal değer gürültüsü, [0,1]. */
function fbm(S: number, seed: number, base: number, oct: number, sx = 1, sy = 1): Float32Array {
  const r = rng(seed);
  const out = new Float32Array(S * S);
  let amp = 1, total = 0;
  for (let o = 0; o < oct; o++) {
    const gx = Math.max(2, Math.round(base * sx * 2 ** o)), gy = Math.max(2, Math.round(base * sy * 2 ** o));
    const grid = new Float32Array(gx * gy);
    for (let i = 0; i < grid.length; i++) grid[i] = r();
    for (let y = 0; y < S; y++) {
      const fy = (y / S) * gy, y0 = Math.floor(fy), ty = fy - y0, y1 = (y0 + 1) % gy;
      const sy2 = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < S; x++) {
        const fx = (x / S) * gx, x0 = Math.floor(fx), tx = fx - x0, x1 = (x0 + 1) % gx;
        const sx2 = tx * tx * (3 - 2 * tx);
        const a = grid[y0 * gx + x0], b = grid[y0 * gx + x1], c = grid[y1 * gx + x0], d = grid[y1 * gx + x1];
        out[y * S + x] += amp * ((a + (b - a) * sx2) * (1 - sy2) + (c + (d - c) * sx2) * sy2);
      }
    }
    total += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

type RGB = [number, number, number];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const hex = (h: number): RGB => [(h >> 16) & 255, (h >> 8) & 255, h & 255];

interface Painted { color: HTMLCanvasElement; height: HTMLCanvasElement }

function paint(kind: TexKind, S: number): Painted {
  const color = document.createElement("canvas"); color.width = color.height = S;
  const height = document.createElement("canvas"); height.width = height.height = S;
  const cc = color.getContext("2d")!, hc = height.getContext("2d")!;
  const ci = cc.createImageData(S, S), hi = hc.createImageData(S, S);
  const seed = kind.split("").reduce((a, c) => a * 31 + c.charCodeAt(0), 7);
  const n1 = fbm(S, seed, 4, 5), n2 = fbm(S, seed + 1, 12, 3), stain = fbm(S, seed + 2, 2, 4);
  const grain = fbm(S, seed + 3, 3, 4, 0.25, 6);
  const r = rng(seed + 9);
  const planks = 8;
  const plankTint = Array.from({ length: planks * 2 }, () => r());
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const u = x / S, v = y / S;
      let c: RGB = [100, 100, 100], h = n1[i];
      switch (kind) {
        case "wood": {
          const pi = Math.floor(v * planks), pv = v * planks - pi;
          const off = (pi % 2) * 0.5;
          const seg = Math.floor(((u + off) % 1) * 2);
          const tint = plankTint[pi * 2 + seg];
          const g = grain[i];
          c = mix(hex(0x2c1d12), hex(0x6b4a2e), 0.25 + g * 0.55 + tint * 0.25);
          c = mix(c, hex(0x1b130c), Math.max(0, stain[i] - 0.55) * 1.6);
          if (pv < 0.05 || pv > 0.96) { c = mix(c, [8, 6, 4], 0.8); h = 0; } else h = 0.45 + g * 0.4;
          break;
        }
        case "wallpaper": {
          const stripe = Math.sin(u * Math.PI * 2 * 12) * 0.5 + 0.5;
          const dm = Math.sin(u * 50) * Math.sin(v * 50);
          c = mix(hex(0x3c4638), hex(0x56604b), stripe * 0.5 + (dm > 0.55 ? 0.25 : 0));
          c = mix(c, hex(0x1f1a12), Math.max(0, stain[i] - 0.5) * 1.8);
          const peel = n2[i] > 0.7 ? (n2[i] - 0.7) * 3 : 0;
          c = mix(c, hex(0x8a8372), peel);
          if (v > 0.93) c = mix(c, hex(0x2a1c10), 0.7);
          h = 0.5 + stripe * 0.1 - peel * 0.2;
          break;
        }
        case "plaster": c = mix(hex(0x6e6b5f), hex(0x9c978a), n1[i]); c = mix(c, hex(0x2c2a20), Math.max(0, stain[i] - 0.5) * 1.5); h = n2[i]; break;
        case "concrete": c = mix(hex(0x3a3d40), hex(0x6a6d70), n1[i]); c = mix(c, hex(0x1a1f1d), Math.max(0, stain[i] - 0.55) * 1.8); if (n2[i] > 0.82) c = mix(c, [20, 20, 20], 0.5); h = n1[i] * 0.6 + n2[i] * 0.4; break;
        case "boards": {
          const bi = Math.floor(u * 12), bu = u * 12 - bi;
          const t = plankTint[bi % plankTint.length];
          c = mix(hex(0x241f1a), hex(0x4d453b), n1[i] * 0.6 + t * 0.4);
          c = mix(c, hex(0x2a3a22), Math.max(0, stain[i] - 0.6) * 1.4);
          if (bu < 0.06) { c = mix(c, [5, 5, 5], 0.8); h = 0; } else h = 0.5 + n2[i] * 0.4;
          break;
        }
        case "tile": {
          const tx = Math.floor(u * 8), ty = Math.floor(v * 8), fx = u * 8 - tx, fy = v * 8 - ty;
          const chk = (tx + ty) % 2 === 0;
          c = chk ? mix(hex(0x8b8f88), hex(0xb2b6ad), n1[i]) : mix(hex(0x3d4540), hex(0x5a635d), n1[i]);
          c = mix(c, hex(0x2d2416), Math.max(0, stain[i] - 0.5) * 1.5);
          if (fx < 0.05 || fy < 0.05) { c = [30, 30, 28]; h = 0; } else h = 0.7;
          break;
        }
        case "carpet": c = mix(hex(0x3a1518), hex(0x5c262a), n2[i]); c = mix(c, hex(0x1a0c0c), Math.max(0, stain[i] - 0.5) * 1.5); h = n2[i] * 0.8 + 0.1; break;
        case "grass": c = mix(hex(0x142414), hex(0x2f4a22), n1[i] * 0.6 + n2[i] * 0.4); h = n2[i]; break;
        case "gravel": c = mix(hex(0x34332f), hex(0x77746b), n2[i]); if (n2[i] > 0.7) c = mix(c, [120, 116, 108], 0.4); h = n2[i]; break;
        case "soil": c = mix(hex(0x1a120c), hex(0x3a2818), n1[i]); c = mix(c, hex(0x0e0a07), Math.max(0, stain[i] - 0.45)); h = n1[i] * 0.7 + 0.2; break;
        case "metal": c = mix(hex(0x32302e), hex(0x6a3a22), Math.max(0, n1[i] - 0.4) * 1.8 + n2[i] * 0.2); c = mix(c, hex(0x95501f), Math.max(0, stain[i] - 0.6) * 1.5); h = n2[i]; break;
        case "cloth": c = mix(hex(0x666666), hex(0xaaaaaa), n2[i]); c = mix(c, hex(0x333333), Math.max(0, stain[i] - 0.55)); h = n2[i]; break;
        case "roof": c = mix(hex(0x15171a), hex(0x2a2d31), n1[i]); h = n2[i]; break;
      }
      const o = i * 4;
      ci.data[o] = c[0]; ci.data[o + 1] = c[1]; ci.data[o + 2] = c[2]; ci.data[o + 3] = 255;
      const hv = Math.max(0, Math.min(255, h * 255));
      hi.data[o] = hi.data[o + 1] = hi.data[o + 2] = hv; hi.data[o + 3] = 255;
    }
  }
  cc.putImageData(ci, 0, 0); hc.putImageData(hi, 0, 0);
  return { color, height };
}

const ROUGH: Record<TexKind, number> = { wood: 0.8, wallpaper: 0.95, plaster: 0.95, concrete: 0.9, boards: 0.9, tile: 0.35, carpet: 1, grass: 1, gravel: 0.95, soil: 0.6, metal: 0.55, cloth: 1, roof: 0.8 };
const BUMP: Record<TexKind, number> = { wood: 1.6, wallpaper: 0.8, plaster: 1.2, concrete: 2, boards: 2.4, tile: 1.4, carpet: 2.2, grass: 2.5, gravel: 4, soil: 2, metal: 1.5, cloth: 1, roof: 1.5 };

interface TexOverride { color?: string; normal?: string; rough?: string; repeat?: number }
export class Materials {
  private cache = new Map<TexKind, THREE.MeshStandardMaterial>();
  private tex = new Map<TexKind, { map: THREE.Texture; bump: THREE.Texture }>();
  private over: Partial<Record<TexKind, { color?: THREE.Texture; normal?: THREE.Texture; rough?: THREE.Texture }>> = {};
  /** public/assets/textures/manifest.json: { "wood": { "color": "/assets/textures/wood_color.jpg", "normal": "...", "rough": "..." } } */
  async loadOverrides() {
    try {
      const r = await fetch("/assets/textures/manifest.json");
      if (!r.ok) return;
      const man = (await r.json()) as Partial<Record<TexKind, TexOverride | null>>;
      const loader = new THREE.TextureLoader();
      for (const [k, v] of Object.entries(man) as [TexKind, TexOverride | null][]) {
        if (!v || !v.color) continue;
        const load = async (u?: string, srgb = false) => {
          if (!u) return undefined;
          try { const t = await loader.loadAsync(u); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(this.maxAniso, 8); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; } catch { return undefined; }
        };
        this.over[k] = { color: await load(v.color, true), normal: await load(v.normal), rough: await load(v.rough) };
      }
      for (const [key, m] of this.cache) this.applyOver(key.split(":")[0] as TexKind, m);
    } catch { /* isteğe bağlı */ }
  }
  private applyOver(kind: TexKind, m: THREE.MeshStandardMaterial) {
    const o = this.over[kind]; if (!o?.color) return;
    m.map = o.color; if (o.normal) { m.normalMap = o.normal; m.bumpMap = null; } if (o.rough) m.roughnessMap = o.rough; m.needsUpdate = true;
  }
  constructor(public quality: Quality, public maxAniso: number) {}
  get(kind: TexKind, opts: { vertexColors?: boolean } = {}): THREE.MeshStandardMaterial {
    const key = (kind + (opts.vertexColors ? ":vc" : "")) as TexKind;
    const hit = this.cache.get(key);
    if (hit) return hit;
    let tx = this.tex.get(kind);
    if (!tx) {
      const { color, height } = paint(kind, SIZES[this.quality]);
      const mk = (cv: HTMLCanvasElement, srgb: boolean) => {
        const t = new THREE.CanvasTexture(cv);
        t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(this.maxAniso, this.quality === "high" ? 8 : 4);
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        return t;
      };
      tx = { map: mk(color, true), bump: mk(height, false) };
      this.tex.set(kind, tx);
    }
    const map = tx.map, bump = tx.bump;
    const m = new THREE.MeshStandardMaterial({
      map, bumpMap: bump, bumpScale: BUMP[kind] * (this.quality === "low" ? 0.5 : 1), roughness: ROUGH[kind], roughnessMap: bump, metalness: kind === "metal" ? 0.55 : 0.02,
      vertexColors: opts.vertexColors ?? false,
    });
    this.cache.set(key, m);
    this.applyOver(kind, m);
    return m;
  }
  dispose() { this.cache.forEach((m) => m.dispose()); this.tex.forEach((t) => { t.map.dispose(); t.bump.dispose(); }); this.cache.clear(); this.tex.clear(); }
}

/** Tüm kullanım için küçük ot/çalı alfa dokusu. */
export function grassBladeTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas"); c.width = 128; c.height = 128;
  const g = c.getContext("2d")!;
  const r = rng(5);
  for (let i = 0; i < 26; i++) {
    const x = 6 + r() * 116, h = 50 + r() * 70, lean = (r() - 0.5) * 30;
    g.strokeStyle = `rgb(${24 + r() * 20},${50 + r() * 40},${20 + r() * 16})`; g.lineWidth = 2 + r() * 2;
    g.beginPath(); g.moveTo(x, 128); g.quadraticCurveTo(x + lean * 0.3, 128 - h * 0.6, x + lean, 128 - h); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
