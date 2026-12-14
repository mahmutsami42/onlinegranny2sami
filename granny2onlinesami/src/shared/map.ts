// Ortak harita tanımı: görsel dünya ve sunucu çarpışması aynı veriyi kullanır.
import type { FloorId } from "./protocol";

export type Level = "B" | "G" | "U" | "A";
export const LEVEL_Y: Record<Level, number> = { B: -3.2, G: 0, U: 3.4, A: 6.8 };
export const WALL_H = 3.2;
const T = 0.2;

export interface Rect { x0: number; z0: number; x1: number; z1: number }
export interface Box extends Rect { y0: number; y1: number; kind: "wall" | "rail" | "prop" | "bound" | "door"; tall?: boolean; ext?: boolean }
export type SurfMat = "wood" | "tile" | "concrete" | "carpet" | "grass" | "gravel" | "soil" | "glass";
export interface Surface extends Rect {
  h0: number; h1: number; ramp?: "x" | "z"; holes?: Rect[]; mat: SurfMat; id: string;
}
export interface DoorDef {
  id: string; level: Level; axis: "x" | "z"; c: number; p: number; w: number;
  hinge: 1 | -1; kind: "door" | "front" | "garage"; noisy: boolean; ext: boolean; y: number;
}
export type PropKind =
  | "bed" | "wardrobe" | "table" | "chair" | "sofa" | "bookcase" | "counter" | "fridge" | "crate" | "barrel"
  | "metalShelf" | "workbench" | "boiler" | "lamp" | "piano" | "bathtub" | "sink" | "toilet" | "washer" | "car"
  | "bush" | "stump" | "tree" | "well" | "cabinet" | "desk" | "fireplace" | "bench" | "rug" | "frame";
export const PROP_DIMS: Record<PropKind, [number, number, number, boolean]> = {
  bed: [1.6, 2.1, 0.6, true], wardrobe: [1.3, 0.65, 2.1, true], table: [1.8, 0.95, 0.8, true], chair: [0.5, 0.5, 0.9, false],
  sofa: [2.2, 0.9, 0.85, true], bookcase: [1.8, 0.4, 2.1, true], counter: [2.4, 0.7, 0.95, true], fridge: [0.8, 0.75, 1.9, true],
  crate: [0.8, 0.8, 0.8, true], barrel: [0.7, 0.7, 1.0, true], metalShelf: [1.6, 0.5, 2.0, true], workbench: [2.0, 0.8, 0.95, true],
  boiler: [1.4, 1.4, 2.2, true], lamp: [0.4, 0.4, 1.6, false], piano: [1.6, 0.7, 1.2, true], bathtub: [1.7, 0.8, 0.6, true],
  sink: [0.6, 0.5, 0.9, true], toilet: [0.5, 0.7, 0.8, true], washer: [0.7, 0.7, 0.95, true], car: [2.0, 4.2, 1.4, true],
  bush: [1.2, 1.2, 1.0, true], stump: [0.6, 0.6, 0.5, true], tree: [0.7, 0.7, 6, true], well: [1.4, 1.4, 1.0, true],
  cabinet: [1.0, 0.5, 1.8, true], desk: [1.6, 0.8, 0.78, true], fireplace: [2.0, 0.5, 1.4, true], bench: [1.6, 0.4, 0.5, true],
  rug: [2.4, 1.6, 0.02, false], frame: [0.6, 0.05, 0.45, false],
};
export interface Prop { k: PropKind; x: number; z: number; lv: Level; rot: number; hide?: boolean; y?: number; id?: string }
export interface HideSpot { id: string; kind: "wardrobe" | "bed"; x: number; y: number; z: number; rot: number; ex: number; ez: number; lv: Level }
export interface PassagePoint { x: number; z: number; lv: Level; y: number }
export interface Passage { id: string; kind: "crawl" | "chute" | "shelf"; a: PassagePoint; b: PassagePoint; twoWay: boolean }
export interface Room { id: string; level: Level | "garden"; x0: number; z0: number; x1: number; z1: number; mat: SurfMat }
export interface Lamp { x: number; y: number; z: number; color: number; intensity: number; flicker: boolean }
export interface SpawnPoint { id: string; x: number; z: number; lv: Level; zone: string; y: number }
export interface Win { x: number; z: number; y: number; axis: "x" | "z"; w: number }

const pt = (x: number, z: number, lv: Level): PassagePoint => ({ x, z, lv, y: LEVEL_Y[lv] });

// ---------- Duvarlar ve kapılar ----------
const walls: Box[] = [];
const doors: DoorDef[] = [];
let doorN = 0;

function W(level: Level, axis: "x" | "z", c: number, a0: number, a1: number, openings: [number, number][] = [], o: { y0?: number; y1?: number; kind?: Box["kind"]; ext?: boolean } = {}) {
  const base = LEVEL_Y[level];
  const y0 = o.y0 ?? base, y1 = o.y1 ?? base + WALL_H;
  const ops = [...openings].sort((a, b) => a[0] - b[0]);
  let cur = a0;
  const segs: [number, number][] = [];
  for (const [g0, g1] of ops) { if (g0 > cur) segs.push([cur, g0]); cur = g1; }
  if (cur < a1) segs.push([cur, a1]);
  for (const [s0, s1] of segs) {
    const e0 = s0 === a0 ? s0 - T / 2 : s0, e1 = s1 === a1 ? s1 + T / 2 : s1;
    const box: Box = axis === "x"
      ? { x0: c - T / 2, x1: c + T / 2, z0: e0, z1: e1, y0, y1, kind: o.kind ?? "wall" }
      : { z0: c - T / 2, z1: c + T / 2, x0: e0, x1: e1, y0, y1, kind: o.kind ?? "wall" };
    if (o.ext) box.ext = true;
    walls.push(box);
  }
}
function D(level: Level, axis: "x" | "z", c: number, p: number, w = 1.2, o: { kind?: DoorDef["kind"]; noisy?: boolean; ext?: boolean; id?: string; hinge?: 1 | -1 } = {}): [number, number] {
  doorN++;
  doors.push({
    id: o.id ?? `d${doorN}`, level, axis, c, p, w, hinge: o.hinge ?? (doorN % 2 === 0 ? 1 : -1), kind: o.kind ?? "door",
    noisy: o.noisy ?? doorN % 3 === 0, ext: o.ext ?? false, y: LEVEL_Y[level],
  });
  return [p - w / 2, p + w / 2];
}

// BODRUM (B)
W("B", "z", 0, 0, 30); W("B", "z", 13, 0, 30, [[11.1, 13]]); W("B", "x", 0, 0, 13); W("B", "x", 30, 0, 13);
W("B", "z", 9, 0, 30, [D("B", "z", 9, 5, 1.2), D("B", "z", 9, 15, 1.2), D("B", "z", 9, 25, 1.2)]);
W("B", "x", 10, 0, 9, [D("B", "x", 10, 4, 1.3)]); W("B", "x", 20, 0, 9, [D("B", "x", 20, 4, 1.3)]);
W("B", "x", 11, 13, 20); W("B", "x", 13, 13, 20);
// ZEMİN (G)
W("G", "z", 0, 0, 30, [D("G", "z", 0, 6, 1.2, { ext: true, noisy: true, id: "back" })], { ext: true });
W("G", "x", 30, 0, 22, [D("G", "x", 30, 17.5, 1.4, { ext: true, id: "patio" })], { ext: true });
W("G", "z", 22, 0, 30, [D("G", "z", 22, 5.5, 5, { kind: "garage", ext: true, id: "garage" }), D("G", "z", 22, 15, 1.6, { kind: "front", ext: true, id: "front" })], { ext: true });
W("G", "x", 0, 0, 22, [], { ext: true });
W("G", "x", 1.8, 0, 9, [D("G", "x", 1.8, 8.0, 1.2)]);
W("G", "z", 9, 0, 30, [D("G", "z", 9, 3, 1.0), D("G", "z", 9, 7, 1.1), D("G", "z", 9, 15, 1.4), D("G", "z", 9, 25, 1.4)]);
W("G", "x", 10, 0, 13, [D("G", "x", 10, 4.5, 1.4), D("G", "x", 10, 11.3, 1.1)]);
W("G", "x", 20, 0, 9, [D("G", "x", 20, 4.5, 1.6)]);
W("G", "x", 4, 9, 13);
W("G", "z", 13, 0, 30, [D("G", "z", 13, 7, 1.1), D("G", "z", 13, 15, 1.6), D("G", "z", 13, 24.5, 1.6), [17, 19]]);
walls.push({ x0: 17, x1: 19, z0: 12.9, z1: 13.1, y0: 0, y1: 2.9, kind: "wall" });
W("G", "x", 11, 13, 22, [D("G", "x", 11, 21, 1.4)]);
W("G", "x", 19, 13, 22, [D("G", "x", 19, 21.2, 1.3)]);
walls.push({ x0: 16.9, x1: 17.1, z0: 13, z1: 20.9, y0: 0, y1: 4.4, kind: "rail" });
walls.push({ x0: 12.9, x1: 13.1, z0: 13, z1: 20, y0: 0, y1: 1.2, kind: "rail" });
// Güney bölümü: yüksek tavan (merdiven boşluğu) için üst duvar uzantıları
W("G", "x", 11, 13, 22, [], { y0: 3.2, y1: 6.6 }); W("G", "x", 19, 13, 22, [], { y0: 3.2, y1: 6.6 });
W("G", "z", 22, 0, 30, [], { y0: 3.2, y1: 6.6, ext: true }); W("G", "x", 0, 13, 22, [], { y0: 3.2, y1: 6.6, ext: true }); W("G", "x", 30, 13, 22, [], { y0: 3.2, y1: 6.6, ext: true });
// ÜST KAT (U)
W("U", "z", 0, 0, 30, [], { ext: true }); W("U", "x", 30, 0, 13, [], { ext: true }); W("U", "x", 0, 0, 13, [], { ext: true });
W("U", "z", 13, 0, 30, [[17, 19]], { ext: true });
W("U", "x", 1.8, 0, 9, [D("U", "x", 1.8, 0.9, 1.0)]); W("U", "z", 9, 0, 1.8);
W("U", "z", 8, 1.8, 30, [D("U", "z", 8, 7, 1.2), D("U", "z", 8, 15, 1.2), D("U", "z", 8, 25, 1.2)]);
W("U", "x", 10, 0, 8, [D("U", "x", 10, 3.5, 1.2)]); W("U", "x", 20, 0, 8, [D("U", "x", 20, 3.5, 1.2)]);
W("U", "x", 24, 8, 13, [D("U", "x", 24, 11.5, 1.0)]);
W("U", "z", 10, 19.5, 23.5, [], { y0: 3.4, y1: 9, kind: "rail" });
// ÇATI ARASI (A)
W("A", "x", 23.5, 0, 13, [[8.2, 10]]); W("A", "x", 30, 0, 13); W("A", "z", 0, 23.5, 30); W("A", "z", 13, 23.5, 30);
// Kulübe
W("G", "z", 4, -12, -8, [], { ext: true }); W("G", "z", 7, -12, -8, [], { ext: true }); W("G", "x", -12, 4, 7, [], { ext: true });
W("G", "x", -8, 4, 7, [D("G", "x", -8, 5.5, 1.0, { ext: true, id: "shed" })], { ext: true });
// Bahçe sınırı (görünmez)
export const GARDEN: Rect = { x0: -16, z0: -14, x1: 46, z1: 38 };
const BY = { y0: -6, y1: 20, kind: "bound" as const };
walls.push({ ...BY, x0: GARDEN.x0 - 1, x1: GARDEN.x0, z0: GARDEN.z0, z1: GARDEN.z1 }, { ...BY, x0: GARDEN.x1, x1: GARDEN.x1 + 1, z0: GARDEN.z0, z1: GARDEN.z1 },
  { ...BY, x0: GARDEN.x0, x1: GARDEN.x1, z0: GARDEN.z0 - 1, z1: GARDEN.z0 }, { ...BY, x0: GARDEN.x0, x1: GARDEN.x1, z0: GARDEN.z1, z1: GARDEN.z1 + 1 });

// ---------- Yüzeyler ----------
export const SURFACES: Surface[] = [
  { id: "ground", x0: GARDEN.x0, z0: GARDEN.z0, x1: GARDEN.x1, z1: GARDEN.z1, h0: 0, h1: 0, mat: "grass", holes: [{ x0: 11, z0: 13, x1: 13, z1: 20 }] },
  { id: "basement", x0: 0, z0: 0, x1: 30, z1: 13, h0: -3.2, h1: -3.2, mat: "concrete" },
  { id: "bshaft", x0: 11, z0: 13, x1: 13, z1: 20, h0: -3.2, h1: -3.2, mat: "concrete" },
  { id: "upper", x0: 0, z0: 0, x1: 30, z1: 13, h0: 3.4, h1: 3.4, mat: "wood", holes: [{ x0: 0, z0: 1.8, x1: 1.8, z1: 9 }] },
  { id: "attic", x0: 23.5, z0: 0, x1: 30, z1: 13, h0: 6.8, h1: 6.8, mat: "wood" },
  // Rampalar (merdivenler): h0 min-koordinatta, h1 max-koordinatta
  { id: "stairMain", x0: 17.05, z0: 13, x1: 19, z1: 20.8, h0: 3.4, h1: 0, ramp: "z", mat: "wood" },
  { id: "stairBase", x0: 11.1, z0: 13.2, x1: 12.9, z1: 20, h0: -3.2, h1: 0, ramp: "z", mat: "concrete" },
  { id: "stairServ", x0: 0.05, z0: 1.8, x1: 1.75, z1: 8.6, h0: 3.4, h1: 0, ramp: "z", mat: "wood" },
  { id: "stairAttic", x0: 19.5, z0: 8.2, x1: 23.5, z1: 10, h0: 3.4, h1: 6.8, ramp: "x", mat: "wood" },
];
const inRect = (r: Rect, x: number, z: number) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;
export function surfaceHeight(s: Surface, x: number, z: number): number {
  if (!s.ramp) return s.h0;
  const t = s.ramp === "z" ? (z - s.z0) / (s.z1 - s.z0) : (x - s.x0) / (s.x1 - s.x0);
  return s.h0 + (s.h1 - s.h0) * Math.min(1, Math.max(0, t));
}
export function groundHeight(x: number, z: number, y: number, stepUp = 0.55): number | null {
  let best: number | null = null;
  for (const s of SURFACES) {
    if (!inRect(s, x, z)) continue;
    if (s.holes && s.holes.some((h) => inRect(h, x, z))) continue;
    const h = surfaceHeight(s, x, z);
    if (h <= y + stepUp && (best === null || h > best)) best = h;
  }
  return best;
}
export function levelOfY(y: number): Level { return y < -1.5 ? "B" : y < 1.7 ? "G" : y < 5.2 ? "U" : "A"; }
export function insideHouse(x: number, z: number) { return x > -0.1 && x < 30.1 && z > -0.1 && z < 22.1; }
export function floorOf(x: number, y: number, z: number): FloorId {
  const l = levelOfY(y);
  if (l === "G" && !insideHouse(x, z)) return "garden";
  return l;
}

// ---------- Odalar ----------
export const ROOMS: Room[] = [
  { id: "kitchen", level: "G", x0: 1.8, z0: 0, x1: 10, z1: 9, mat: "tile" },
  { id: "nookG", level: "G", x0: 0, z0: 0, x1: 1.8, z1: 9, mat: "wood" },
  { id: "pantry", level: "G", x0: 0, z0: 9, x1: 4, z1: 13, mat: "wood" },
  { id: "laundry", level: "G", x0: 4, z0: 9, x1: 10, z1: 13, mat: "tile" },
  { id: "hallway", level: "G", x0: 10, z0: 9, x1: 30, z1: 13, mat: "wood" },
  { id: "dining", level: "G", x0: 10, z0: 0, x1: 20, z1: 9, mat: "wood" },
  { id: "study", level: "G", x0: 20, z0: 0, x1: 30, z1: 9, mat: "wood" },
  { id: "garage", level: "G", x0: 0, z0: 13, x1: 11, z1: 22, mat: "concrete" },
  { id: "hall", level: "G", x0: 11, z0: 13, x1: 19, z1: 22, mat: "wood" },
  { id: "living", level: "G", x0: 19, z0: 13, x1: 30, z1: 22, mat: "carpet" },
  { id: "bed1", level: "U", x0: 1.8, z0: 0, x1: 10, z1: 8, mat: "wood" },
  { id: "bed2", level: "U", x0: 10, z0: 0, x1: 20, z1: 8, mat: "wood" },
  { id: "bed3", level: "U", x0: 20, z0: 0, x1: 30, z1: 8, mat: "wood" },
  { id: "landing", level: "U", x0: 0, z0: 8, x1: 24, z1: 13, mat: "wood" },
  { id: "bath", level: "U", x0: 24, z0: 8, x1: 30, z1: 13, mat: "tile" },
  { id: "nookU", level: "U", x0: 0, z0: 0, x1: 1.8, z1: 1.8, mat: "wood" },
  { id: "attic", level: "A", x0: 23.5, z0: 0, x1: 30, z1: 13, mat: "wood" },
  { id: "storage", level: "B", x0: 0, z0: 0, x1: 10, z1: 9, mat: "concrete" },
  { id: "boiler", level: "B", x0: 10, z0: 0, x1: 20, z1: 9, mat: "concrete" },
  { id: "workshop", level: "B", x0: 20, z0: 0, x1: 30, z1: 9, mat: "concrete" },
  { id: "bcorr", level: "B", x0: 0, z0: 9, x1: 30, z1: 13, mat: "concrete" },
  { id: "shed", level: "garden", x0: -12, z0: 4, x1: -8, z1: 7, mat: "wood" },
];
export const OUTDOOR_ZONES: (Rect & { mat: SurfMat; id: string })[] = [
  { id: "pathFront", x0: 13.4, z0: 22, x1: 16.6, z1: 38, mat: "gravel" },
  { id: "drive", x0: 2.5, z0: 22, x1: 8.5, z1: 38, mat: "gravel" },
  { id: "bedE", x0: 34, z0: 3, x1: 43, z1: 10, mat: "soil" },
  { id: "bedW", x0: -14, z0: 17, x1: -6, z1: 25, mat: "soil" },
  { id: "wet", x0: 20, z0: 24, x1: 30, z1: 32, mat: "soil" },
];
export const CREAKY: (Rect & { lv: Level })[] = [
  { x0: 10, z0: 9, x1: 30, z1: 13, lv: "G" }, { x0: 0, z0: 8, x1: 24, z1: 13, lv: "U" }, { x0: 1.8, z0: 0, x1: 10, z1: 8, lv: "U" },
  { x0: 11, z0: 13, x1: 19, z1: 22, lv: "G" }, { x0: 23.5, z0: 0, x1: 30, z1: 13, lv: "A" },
];
export const GLASS_PATCHES: { x: number; z: number; r: number; lv: Level }[] = [
  { x: 22.5, z: 15.5, r: 1.3, lv: "G" }, { x: 26, z: 10.5, r: 1.1, lv: "U" }, { x: 16, z: 6.5, r: 1.1, lv: "G" },
];
export function surfaceMatAt(x: number, y: number, z: number): SurfMat {
  const lv = levelOfY(y);
  for (const g of GLASS_PATCHES) if (g.lv === lv && (x - g.x) ** 2 + (z - g.z) ** 2 < g.r * g.r) return "glass";
  if (lv === "G" && !insideHouse(x, z)) {
    for (const z2 of OUTDOOR_ZONES) if (inRect(z2, x, z)) return z2.mat;
    return "grass";
  }
  for (const r of ROOMS) if (r.level === lv && inRect(r, x, z)) return r.mat;
  return lv === "B" ? "concrete" : "wood";
}
export function isCreaky(x: number, y: number, z: number) {
  const lv = levelOfY(y);
  return CREAKY.some((c) => c.lv === lv && inRect(c, x, z));
}

// ---------- Eşyalar ----------
const P = (k: PropKind, x: number, z: number, lv: Level, rot = 0, hide = false): Prop => ({ k, x, z, lv, rot, hide });
export const PROPS: Prop[] = [
  // Mutfak
  P("counter", 3.4, 0.45, "G"), P("counter", 8.7, 0.45, "G"), P("fridge", 9.55, 1.8, "G", 3), P("table", 5.5, 4.5, "G"),
  P("chair", 4.7, 5.5, "G"), P("chair", 6.3, 5.5, "G", 2), P("chair", 5.5, 3.4, "G", 2), P("cabinet", 2.3, 6.0, "G", 1), P("barrel", 9.4, 6.5, "G"),
  // Kiler / çamaşır
  P("metalShelf", 2.0, 12.65, "G", 2), P("crate", 3.4, 12.2, "G"), P("washer", 4.8, 9.6, "G"), P("washer", 5.6, 9.6, "G"), P("sink", 9.5, 12.5, "G", 2), P("crate", 4.6, 12.4, "G"),
  // Garaj
  P("car", 5.5, 17.5, "G"), P("workbench", 0.55, 15.5, "G", 1), P("metalShelf", 0.4, 19.8, "G", 1), P("barrel", 10.4, 14.0, "G"), P("crate", 9.7, 14.4, "G"),
  P("wardrobe", 10.4, 17.5, "G", 3, true), P("crate", 2.2, 21.3, "G"),
  // Giriş holü
  P("lamp", 12.0, 21.5, "G"), P("chair", 14.0, 14.0, "G", 2), P("rug", 15, 17.5, "G"),
  // Oturma odası
  P("sofa", 23.5, 19.7, "G", 2), P("table", 23.5, 17.0, "G"), P("piano", 28.9, 15.2, "G", 3), P("fireplace", 26.5, 21.65, "G", 2), P("wardrobe", 20.7, 13.45, "G", 0, true),
  P("lamp", 29.2, 20.8, "G"), P("rug", 23.5, 18, "G"), P("chair", 27, 17.5, "G", 1),
  // Koridor
  P("bench", 20.5, 12.55, "G", 2), P("cabinet", 12.2, 9.45, "G"), P("lamp", 29, 12.3, "G"),
  // Yemek odası
  P("table", 14.1, 4.5, "G"), P("table", 15.9, 4.5, "G"), P("chair", 13.2, 3.4, "G", 2), P("chair", 16.8, 3.4, "G", 2), P("chair", 13.2, 5.6, "G"), P("chair", 16.8, 5.6, "G"),
  P("cabinet", 19.55, 1.5, "G", 3), P("rug", 15, 4.5, "G"),
  // Çalışma odası
  P("desk", 24.5, 2.2, "G"), P("chair", 24.5, 3.1, "G", 2), P("bookcase", 22.5, 0.4, "G"), P("bookcase", 27.5, 0.4, "G"), P("bookcase", 29.65, 4.5, "G", 3), P("wardrobe", 21.0, 8.4, "G", 2, true), P("lamp", 21.2, 1.0, "G"),
  // Üst kat — yatak odaları
  P("bed", 6.5, 1.2, "U", 0, true), P("wardrobe", 9.3, 0.5, "U", 0, true), P("desk", 3.6, 0.5, "U"), P("rug", 4.5, 4.5, "U"), P("chair", 3.6, 1.4, "U", 2),
  P("bed", 16.5, 1.2, "U", 0, true), P("wardrobe", 12.5, 0.5, "U", 0, true), P("cabinet", 19.5, 6.8, "U", 3), P("rug", 15, 4, "U"),
  P("bed", 27.5, 1.2, "U", 0, true), P("wardrobe", 21.5, 0.5, "U", 0, true), P("cabinet", 29.5, 6.0, "U", 3), P("rug", 25, 4.5, "U"), P("lamp", 22, 6.8, "U"),
  P("cabinet", 12.5, 12.6, "U", 2), P("bench", 6, 12.6, "U", 2), P("lamp", 17, 9.0, "U"),
  P("bathtub", 29.5, 12.0, "U", 3), P("sink", 26.5, 12.6, "U", 2), P("toilet", 28.0, 8.6, "U"),
  // Çatı arası
  P("crate", 28.8, 1.0, "A"), P("crate", 27.5, 1.2, "A"), P("crate", 25, 12.2, "A"), P("wardrobe", 24.4, 0.5, "A", 0, true), P("rug", 26, 6, "A"), P("barrel", 29.4, 12.2, "A"),
  // Bodrum
  P("metalShelf", 0.4, 3.0, "B", 1), P("metalShelf", 0.4, 4.8, "B", 1), P("crate", 8.8, 1.0, "B"), P("barrel", 9.3, 7.5, "B"), P("wardrobe", 5.0, 0.5, "B", 0, true),
  P("boiler", 14.5, 1.3, "B"), P("barrel", 18.8, 1.0, "B"), P("barrel", 18.8, 2.0, "B"), P("metalShelf", 11.0, 7.8, "B"),
  P("workbench", 25, 0.6, "B"), P("workbench", 29.5, 6.0, "B", 3), P("metalShelf", 22, 0.5, "B"), P("crate", 29.3, 12.3, "B"), P("barrel", 0.5, 12.4, "B"),
  // Kulübe
  P("workbench", -11.5, 5.5, "G", 1), P("crate", -9.0, 4.7, "G"),
  // Bahçe
  P("bush", -3, 2, "G"), P("bush", -3, 18, "G"), P("bush", 33, 26, "G"), P("bush", 3, -3, "G"), P("bush", 20, -2.5, "G"), P("bush", 35, 1.5, "G"),
  P("tree", -4, 10, "G"), P("tree", 35, 16, "G"), P("tree", -2, 25, "G"), P("tree", 32, -1, "G"), P("tree", 10, 33, "G"), P("tree", 24, 36, "G"),
  P("well", 38, 22, "G"), P("stump", 10, 26, "G"), P("stump", 25, 27, "G"),
];
export function propDims(p: Prop): { w: number; d: number; h: number; solid: boolean } {
  const [w, d, h, solid] = PROP_DIMS[p.k];
  return { w, d, h, solid };
}
export function propBox(p: Prop): Box {
  const { w, d, h } = propDims(p);
  const odd = p.rot % 2 === 1;
  const hx = (odd ? d : w) / 2, hz = (odd ? w : d) / 2;
  const y = LEVEL_Y[p.lv] + (p.y ?? 0);
  return { x0: p.x - hx, x1: p.x + hx, z0: p.z - hz, z1: p.z + hz, y0: y, y1: y + h, kind: "prop", tall: h >= 1.5 };
}
const propSolids: Box[] = PROPS.filter((p) => propDims(p).solid).map(propBox);

export const HIDE_SPOTS: HideSpot[] = PROPS.filter((p) => p.hide).map((p, i) => {
  const { d } = propDims(p);
  const a = (p.rot * Math.PI) / 2;
  const fx = Math.sin(a), fz = Math.cos(a);
  const off = d / 2 + 0.85;
  const y = LEVEL_Y[p.lv];
  return { id: `h${i + 1}`, kind: p.k === "bed" ? "bed" : "wardrobe", x: p.x, y, z: p.z, rot: p.rot, ex: p.x + fx * off, ez: p.z + fz * off, lv: p.lv };
});

export const PASSAGES: Passage[] = [
  { id: "crawl", kind: "crawl", a: pt(1.0, 10.8, "G"), b: pt(1.2, 7.6, "B"), twoWay: true },
  { id: "chute", kind: "chute", a: pt(1.0, 11.5, "U"), b: pt(3.0, 11.0, "B"), twoWay: false },
  { id: "shelf", kind: "shelf", a: pt(28.5, 4.5, "G"), b: pt(28.8, 3.0, "A"), twoWay: true },
];

// ---------- Çıkışlar ----------
export const FRONT_DOOR = { x: 15, z: 21.0, y: 0 };
export const FRONT_EXIT_ZONE: Rect = { x0: 13.4, z0: 22.6, x1: 16.6, z1: 27 };
export const CAR = { x: 5.5, z: 17.5, y: 0, reach: 3.3 };
export const EXIT_POINTS = [{ x: FRONT_DOOR.x, z: 22, y: 0 }, { x: CAR.x, z: CAR.z, y: 0 }];

// ---------- Doğma noktaları ----------
const sp = (id: string, x: number, z: number, lv: Level, zone: string): SpawnPoint => ({ id, x, z, lv, zone, y: LEVEL_Y[lv] });
export const ITEM_SPAWNS: SpawnPoint[] = [
  sp("i1", 3.6, 2.8, "G", "gn"), sp("i2", 3.3, 11.3, "G", "gn"), sp("i3", 8.2, 12.2, "G", "gn"), sp("i4", 12.2, 7.5, "G", "gn"),
  sp("i5", 22.2, 6.8, "G", "gn"), sp("i6", 28, 11, "G", "gn"), sp("i7", 27, 19.5, "G", "gs"), sp("i8", 14.2, 19.2, "G", "gs"),
  sp("i9", 9.2, 20.5, "G", "gs"), sp("i10", 3.5, 5.5, "U", "up"), sp("i11", 14.5, 5.5, "U", "up"), sp("i12", 28, 6, "U", "up"),
  sp("i13", 27.5, 10.2, "U", "up"), sp("i14", 27, 6, "A", "up"), sp("i15", 3.5, 4.0, "B", "bs"), sp("i16", 17.5, 6.5, "B", "bs"),
  sp("i17", 27.5, 2.8, "B", "bs"), sp("i18", -9.8, 5.8, "G", "out"), sp("i19", 36.5, 8.0, "G", "out"), sp("i20", 20, 11, "B", "bs"),
];
export const BONUS_SPAWNS: SpawnPoint[] = [
  sp("b1", 7.5, 7, "G", "gn"), sp("b2", 17.5, 7.5, "G", "gn"), sp("b3", 21.5, 17, "G", "gs"), sp("b4", 2.5, 18.5, "G", "gs"),
  sp("b5", 8, 6.2, "U", "up"), sp("b6", 23, 5.5, "U", "up"), sp("b7", 7, 11, "B", "bs"), sp("b8", 22.5, 7.2, "B", "bs"), sp("b9", -5, 27, "G", "out"),
];
export const SURVIVOR_SPAWNS: SpawnPoint[] = [
  sp("s1", -6, 16, "G", "out"), sp("s2", 36, 12, "G", "out"), sp("s3", 15, -5, "G", "out"), sp("s4", 34, 30, "G", "out"),
  sp("s5", -6, 30, "G", "out"), sp("s6", 22, -6, "G", "out"), sp("s7", 8, 30, "G", "out"), sp("s8", 41, 22, "G", "out"), sp("s9", -10, -8, "G", "out"),
  sp("s10", 25, 18.5, "G", "gs"), sp("s11", 14, 7, "U", "up"),
];
export const HUNTER_SPAWNS: SpawnPoint[] = [sp("h1", 23.5, 4.5, "B", "bs"), sp("h2", 26.5, 5.0, "B", "bs")];

// ---------- Pencereler ve lambalar ----------
export const WINDOWS: Win[] = [
  { x: 3.5, z: 0, y: 1.1, axis: "z", w: 1.1 }, { x: 14, z: 0, y: 1.1, axis: "z", w: 1.1 }, { x: 25, z: 0, y: 1.1, axis: "z", w: 1.1 },
  { x: 5, z: 0, y: 4.5, axis: "z", w: 1.1 }, { x: 15, z: 0, y: 4.5, axis: "z", w: 1.1 }, { x: 25, z: 0, y: 4.5, axis: "z", w: 1.1 },
  { x: 21, z: 22, y: 1.1, axis: "z", w: 1.3 }, { x: 27, z: 22, y: 1.1, axis: "z", w: 1.3 }, { x: 12, z: 13, y: 4.5, axis: "z", w: 1.1 },
  { x: 5, z: 13, y: 4.5, axis: "z", w: 1.1 }, { x: 24, z: 13, y: 4.5, axis: "z", w: 1.1 }, { x: 30, z: 4.5, y: 1.1, axis: "x", w: 1.1 },
  { x: 30, z: 4, y: 4.5, axis: "x", w: 1.1 }, { x: 30, z: 11, y: 4.5, axis: "x", w: 0.8 }, { x: 0, z: 4, y: 4.5, axis: "x", w: 1.1 },
  { x: 0, z: 17, y: 1.1, axis: "x", w: 1.1 }, { x: 0, z: 11, y: 1.1, axis: "x", w: 0.8 }, { x: 0, z: 11.5, y: 4.5, axis: "x", w: 0.8 },
];
const lamp = (x: number, z: number, lv: Level, color = 0xffc880, intensity = 1, flicker = false, h = 2.8): Lamp => ({ x, z, y: LEVEL_Y[lv] + h, color, intensity, flicker });
export const LAMPS: Lamp[] = [
  lamp(5.8, 4.5, "G", 0xffd9a0, 1, true), lamp(15, 4.5, "G"), lamp(25, 4.5, "G", 0xffc070, 0.9), lamp(20, 11, "G", 0xffc880, 0.8, true), lamp(5, 11, "G", 0xdfe8ff, 0.8),
  lamp(15, 17.5, "G", 0xffc070, 1.1), lamp(24.5, 17.5, "G", 0xff9f60, 0.9), lamp(5.5, 17.5, "G", 0xdfe8ff, 0.9, true), lamp(2, 11, "G", 0xffc880, 0.5),
  lamp(6, 4, "U", 0xffc070, 0.9), lamp(15, 4, "U", 0xffc880, 0.9), lamp(25, 4, "U", 0xffb060, 0.8, true), lamp(10, 10.5, "U", 0xffc880, 0.9), lamp(20, 11, "U", 0xffc070, 0.8, true),
  lamp(27, 10.5, "U", 0xdfe8ff, 0.8), lamp(26.5, 6.5, "A", 0xffb060, 0.8, true, 2.6),
  lamp(5, 4.5, "B", 0xc8ffd0, 0.9), lamp(15, 4.5, "B", 0xffb070, 1, true), lamp(25, 4.5, "B", 0xffe0a0, 1), lamp(8, 11, "B", 0xffe0a0, 0.9), lamp(22, 11, "B", 0xffe0a0, 0.9, true), lamp(12, 16, "B", 0xffe0a0, 0.6),
  lamp(15, 21.4, "G", 0xffe0a0, 1, true, 2.6), lamp(-10, 5.5, "G", 0xffe0a0, 0.8, true, 2.3), lamp(1.5, 16, "G", 0xffe0a0, 0.0, false, 2.4),
];

// ---------- Çarpışma verisi ----------
export const STATIC_SOLIDS: Box[] = [...walls, ...propSolids];
export const DOORS: DoorDef[] = doors;
export function doorBox(d: DoorDef): Box {
  const y0 = d.y, y1 = d.y + WALL_H;
  const h = d.w / 2;
  return d.axis === "x"
    ? { x0: d.c - 0.06, x1: d.c + 0.06, z0: d.p - h, z1: d.p + h, y0, y1, kind: "door" }
    : { z0: d.c - 0.06, z1: d.c + 0.06, x0: d.p - h, x1: d.p + h, y0, y1, kind: "door" };
}
export const DOOR_BOXES: Record<string, Box> = Object.fromEntries(doors.map((d) => [d.id, doorBox(d)]));
const LOS_STATIC = STATIC_SOLIDS.filter((b) => b.kind === "wall" || b.kind === "rail" || (b.kind === "prop" && b.tall));

export function circleHitsBox(px: number, pz: number, r: number, b: Rect): boolean {
  const cx = Math.max(b.x0, Math.min(px, b.x1)), cz = Math.max(b.z0, Math.min(pz, b.z1));
  return (px - cx) ** 2 + (pz - cz) ** 2 < r * r;
}
export function segmentHitsBox(ax: number, ay: number, az: number, bx: number, by: number, bz: number, b: Box): boolean {
  let t0 = 0, t1 = 1;
  const d = [bx - ax, by - ay, bz - az], o = [ax, ay, az], mn = [b.x0, b.y0, b.z0], mx = [b.x1, b.y1, b.z1];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < mn[i] || o[i] > mx[i]) return false; continue; }
    let ta = (mn[i] - o[i]) / d[i], tb = (mx[i] - o[i]) / d[i];
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 > t1) return false;
  }
  return true;
}
/** Görüş hattı: duvarlar, kapalı kapılar ve uzun eşyalar engeller. Farklı katlar birbirini görmez. */
export function lineOfSight(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, dyn: Box[] = []): boolean {
  if (Math.abs(a.y - b.y) > 2.4) return false;
  const ay = a.y + 1.4, by = b.y + 1.4;
  for (const w of LOS_STATIC) if (segmentHitsBox(a.x, ay, a.z, b.x, by, b.z, w)) return false;
  for (const w of dyn) if (segmentHitsBox(a.x, ay, a.z, b.x, by, b.z, w)) return false;
  return true;
}
/** Ses tıkanması: iki nokta arasındaki duvar/kapı sayısı. */
export function wallsBetween(ax: number, ay: number, az: number, bx: number, by: number, bz: number, dyn: Box[] = []): number {
  let n = 0;
  const y0 = Math.min(ay, by) + 1.2, y1 = Math.max(ay, by) + 1.2;
  for (const w of STATIC_SOLIDS) if (w.kind === "wall" && segmentHitsBox(ax, y0, az, bx, y1, bz, w)) n++;
  for (const w of dyn) if (segmentHitsBox(ax, y0, az, bx, y1, bz, w)) n++;
  if (Math.abs(ay - by) > 2.4) n += 2;
  return n;
}
