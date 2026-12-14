"use client";
import { useEffect, useRef } from "react";
import { GARDEN, PROPS, ROOMS, STATIC_SOLIDS, SURFACES, floorOf, CAR, FRONT_DOOR } from "@/shared/map";
import type { FloorId, Snapshot } from "@/shared/protocol";
import { t } from "@/shared/strings";
import type { Engine } from "../game/engine";

const LV_Y: Record<string, number> = { B: -3.2, G: 0, U: 3.4, A: 6.8 };

/** Kat planı. Gürültü işaretleri yalnızca avcı için verilir; canlı oyuncu işareti hiçbir zaman çizilmez. */
export default function HouseMap({ engine, floor, size, hunter }: { engine: Engine | null; floor: FloorId; size: number; hunter: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0;
    const cv = ref.current; if (!cv) return;
    const ctx = cv.getContext("2d")!;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const W = cv.width, H = cv.height;
      ctx.clearRect(0, 0, W, H);
      const garden = floor === "garden";
      const b = garden ? { x0: GARDEN.x0, z0: GARDEN.z0, x1: GARDEN.x1, z1: GARDEN.z1 } : { x0: -1, z0: -1, x1: 31, z1: 23 };
      const sc = Math.min(W / (b.x1 - b.x0), H / (b.z1 - b.z0));
      const ox = (W - (b.x1 - b.x0) * sc) / 2, oz = (H - (b.z1 - b.z0) * sc) / 2;
      const X = (x: number) => ox + (x - b.x0) * sc, Z = (z: number) => oz + (z - b.z0) * sc;
      ctx.fillStyle = "rgba(8,10,14,0.92)"; ctx.fillRect(0, 0, W, H);
      if (garden) {
        ctx.fillStyle = "rgba(30,60,32,0.35)"; ctx.fillRect(X(GARDEN.x0), Z(GARDEN.z0), (GARDEN.x1 - GARDEN.x0) * sc, (GARDEN.z1 - GARDEN.z0) * sc);
        ctx.strokeStyle = "rgba(120,200,120,0.5)"; ctx.setLineDash([6, 4]); ctx.strokeRect(X(GARDEN.x0), Z(GARDEN.z0), (GARDEN.x1 - GARDEN.x0) * sc, (GARDEN.z1 - GARDEN.z0) * sc); ctx.setLineDash([]);
        ctx.fillStyle = "rgba(20,60,30,0.9)";
        for (const p of PROPS) if (p.k === "tree" || p.k === "bush") { ctx.beginPath(); ctx.arc(X(p.x), Z(p.z), p.k === "tree" ? 0.9 * sc : 0.6 * sc, 0, 7); ctx.fill(); }
        ctx.fillStyle = "rgba(90,90,100,0.9)"; ctx.fillRect(X(0), Z(0), 30 * sc, 22 * sc);
        const shed = ROOMS.find((r) => r.id === "shed")!;
        ctx.fillStyle = "rgba(120,90,50,0.9)"; ctx.fillRect(X(shed.x0), Z(shed.z0), (shed.x1 - shed.x0) * sc, (shed.z1 - shed.z0) * sc);
        ctx.fillStyle = "#ddd"; ctx.font = `${Math.max(9, sc * 1.4)}px system-ui`; ctx.fillText(t("room.shed"), X(shed.x0 - 1), Z(shed.z0 - 0.5));
      } else {
        const y0 = LV_Y[floor];
        for (const r of ROOMS) {
          if (r.level !== floor) continue;
          ctx.fillStyle = "rgba(70,78,96,0.45)"; ctx.fillRect(X(r.x0), Z(r.z0), (r.x1 - r.x0) * sc, (r.z1 - r.z0) * sc);
          ctx.fillStyle = "rgba(230,230,240,0.85)"; ctx.font = `${Math.max(8, Math.min(13, sc * 0.55))}px system-ui`; ctx.textAlign = "center";
          if ((r.x1 - r.x0) * sc > 40) ctx.fillText(t("room." + r.id), X((r.x0 + r.x1) / 2), Z((r.z0 + r.z1) / 2));
        }
        ctx.textAlign = "start";
        for (const s of SURFACES) if (s.ramp && Math.abs(Math.min(s.h0, s.h1) - y0) < 3.5 && ((floor === "G" && (s.id === "stairMain" || s.id === "stairServ" || s.id === "stairBase")) || (floor === "U" && (s.id === "stairMain" || s.id === "stairServ" || s.id === "stairAttic")) || (floor === "B" && s.id === "stairBase") || (floor === "A" && s.id === "stairAttic"))) {
          ctx.fillStyle = "rgba(200,170,90,0.45)"; ctx.fillRect(X(s.x0), Z(s.z0), (s.x1 - s.x0) * sc, (s.z1 - s.z0) * sc);
        }
        ctx.fillStyle = "rgba(190,196,210,0.95)";
        for (const w of STATIC_SOLIDS) { if (w.kind !== "wall" || w.y1 - w.y0 < 2.5 || Math.abs(w.y0 - y0) > 0.1) continue; ctx.fillRect(X(w.x0), Z(w.z0), Math.max(1.2, (w.x1 - w.x0) * sc), Math.max(1.2, (w.z1 - w.z0) * sc)); }
        if (floor === "G") {
          ctx.fillStyle = "#5aff8a"; ctx.fillRect(X(FRONT_DOOR.x - 0.8), Z(22) - 3, 1.6 * sc, 6); ctx.fillStyle = "#ffd24a"; ctx.fillRect(X(CAR.x - 1), Z(CAR.z - 2.1), 2 * sc, 4.2 * sc);
        }
      }
      const snap: Snapshot | null | undefined = engine?.snap;
      if (hunter && engine) {
        // Hunter'ın bildiği tuzaklar
        if (snap) for (const tr of snap.traps) if (floorOf(tr.x, tr.y, tr.z) === floor) { ctx.fillStyle = "#ff4a3a"; ctx.beginPath(); ctx.moveTo(X(tr.x), Z(tr.z) - 5); ctx.lineTo(X(tr.x) + 5, Z(tr.z) + 4); ctx.lineTo(X(tr.x) - 5, Z(tr.z) + 4); ctx.fill(); }
        // Geçici ses işaretleri (kaynağın yeri, canlı konum değil)
        const now = performance.now();
        for (const n of engine.getNoises()) {
          if (n.floor !== floor) continue;
          const a = 1 - (now - n.born) / n.ttl, grow = 1 + (1 - a) * 0.7;
          const r = (1.6 + n.loud * 2.6) * sc * grow;
          ctx.beginPath(); ctx.arc(X(n.x), Z(n.z), r, 0, 7); ctx.fillStyle = `rgba(255,140,40,${0.28 * a})`; ctx.fill();
          ctx.lineWidth = 2; ctx.strokeStyle = `rgba(255,170,70,${0.9 * a})`; ctx.stroke();
        }
        const me = engine.getMe();
        if (floorOf(me.x, me.y, me.z) === floor) {
          ctx.save(); ctx.translate(X(me.x), Z(me.z)); ctx.rotate(-me.yaw + Math.PI); ctx.fillStyle = "#6ab8ff";
          ctx.beginPath(); ctx.moveTo(0, 7); ctx.lineTo(5, -5); ctx.lineTo(-5, -5); ctx.closePath(); ctx.fill(); ctx.restore();
        }
      }
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [engine, floor, hunter]);
  return <canvas ref={ref} width={size} height={Math.round(size * (floor === "garden" ? 0.84 : 0.75))} className="rounded-lg border border-white/15 bg-black/70" style={{ width: size, height: Math.round(size * (floor === "garden" ? 0.84 : 0.75)) }} />;
}
