// Paylaşılan hareket/çarpışma. Sunucu otoriter; istemci aynı kodla tahmin yapar.
import { EYE_HEIGHT, GRAVITY, PLAYER_HEIGHT, PLAYER_RADIUS, TICK_DT } from "./constants";
import { STATIC_SOLIDS, circleHitsBox, groundHeight, type Box } from "./map";
import type { Cmd } from "./protocol";

export interface Kin { x: number; y: number; z: number; vy: number }

const CELL = 4;
const cellKey = (cx: number, cz: number) => (cx + 100) * 1000 + (cz + 100);
const GRID = new Map<number, Box[]>();
for (const b of STATIC_SOLIDS) {
  for (let cx = Math.floor(b.x0 / CELL); cx <= Math.floor(b.x1 / CELL); cx++) {
    for (let cz = Math.floor(b.z0 / CELL); cz <= Math.floor(b.z1 / CELL); cz++) {
      const k = cellKey(cx, cz);
      const l = GRID.get(k);
      if (l) l.push(b); else GRID.set(k, [b]);
    }
  }
}

export function blockedAt(x: number, z: number, y: number, dyn: Box[], r = PLAYER_RADIUS): boolean {
  const top = y + PLAYER_HEIGHT;
  const c0x = Math.floor((x - r) / CELL), c1x = Math.floor((x + r) / CELL), c0z = Math.floor((z - r) / CELL), c1z = Math.floor((z + r) / CELL);
  for (let cx = c0x; cx <= c1x; cx++) {
    for (let cz = c0z; cz <= c1z; cz++) {
      const l = GRID.get(cellKey(cx, cz));
      if (!l) continue;
      for (let i = 0; i < l.length; i++) {
        const b = l[i];
        if (y + 0.05 < b.y1 && top > b.y0 && circleHitsBox(x, z, r, b)) return true;
      }
    }
  }
  for (let i = 0; i < dyn.length; i++) {
    const b = dyn[i];
    if (y + 0.05 < b.y1 && top > b.y0 && circleHitsBox(x, z, r, b)) return true;
  }
  return false;
}

export function stepKin(k: Kin, dx: number, dz: number, dt: number, dyn: Box[]) {
  const nx = k.x + dx;
  if (!blockedAt(nx, k.z, k.y, dyn)) k.x = nx;
  const nz = k.z + dz;
  if (!blockedAt(k.x, nz, k.y, dyn)) k.z = nz;
  const h = groundHeight(k.x, k.z, k.y);
  if (h === null) {
    k.vy -= GRAVITY * dt;
    k.y += k.vy * dt;
  } else if (k.y < h) {
    k.y = h; k.vy = 0;
  } else if (k.y - h <= 0.4 && k.vy <= 0.001) {
    k.y = h; k.vy = 0;
  } else {
    k.vy -= GRAVITY * dt;
    k.y = Math.max(h, k.y + k.vy * dt);
    if (k.y === h) k.vy = 0;
  }
}

/** Tek bir komutu uygular. speed: m/s (rol hızı × çarpanlar, gizli yürüyüş dahil). */
export function applyCmd(k: Kin, cmd: Pick<Cmd, "mx" | "mz" | "yaw">, speed: number, dyn: Box[], dt = TICK_DT) {
  let mx = Math.max(-1, Math.min(1, cmd.mx)), mz = Math.max(-1, Math.min(1, cmd.mz));
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  const s = Math.sin(cmd.yaw), c = Math.cos(cmd.yaw);
  // ileri = (-sin, -cos), sağ = (cos, -sin)
  const vx = (-s * mz + c * mx) * speed, vz = (-c * mz - s * mx) * speed;
  stepKin(k, vx * dt, vz * dt, dt, dyn);
}

export function isFreeSpot(x: number, y: number, z: number, dyn: Box[] = [], r = PLAYER_RADIUS): boolean {
  const h = groundHeight(x, z, y, 0.4);
  if (h === null || Math.abs(h - y) > 0.4) return false;
  return !blockedAt(x, z, h, dyn, r);
}

export function eyePos(k: { x: number; y: number; z: number }) { return { x: k.x, y: k.y + EYE_HEIGHT, z: k.z }; }
export function dist2(ax: number, az: number, bx: number, bz: number) { return Math.hypot(ax - bx, az - bz); }
