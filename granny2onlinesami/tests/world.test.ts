/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, expect, it } from "vitest";
import * as THREE from "three";

// Sahte canvas: Node'da dünya/avatar kurulumunun hatasız çalıştığını doğrular (WebGL gerekmez).
const ctx2d = () => ({ createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {}, fillRect() {}, beginPath() {}, moveTo() {}, quadraticCurveTo() {}, stroke() {}, fill() {}, arc() {}, createRadialGradient: () => ({ addColorStop() {} }), fillText() {}, roundRect() {}, strokeStyle: "", fillStyle: "", lineWidth: 0 });

describe("3B dünya", () => {
  it("düşük/orta kalitede kurulur, güncellenir ve anlık görüntü uygular", async () => {
    (globalThis as any).document = { createElement: () => ({ width: 0, height: 0, getContext: ctx2d }) };
    (globalThis as any).window = globalThis;
    const { World } = await import("@/client/game/world");
    for (const q of ["low", "medium"] as const) {
      const scene = new THREE.Scene();
      const w = new World(scene, q, 4);
      let draw = 0;
      scene.traverse((o: any) => { if (o.isMesh || o.isLine || o.isPoints || o.isSprite || o.isInstancedMesh) draw++; });
      console.log(q, "drawables", draw);
      expect(draw).toBeGreaterThan(5);
      expect(draw).toBeLessThan(400);
      w.update(0.016, 1, new THREE.Vector3(15, 1.5, 11), true);
      w.update(0.016, 1.1, new THREE.Vector3(15, 1.5, 30), false);
      w.applySnapshot({
        t: "snap", time: 400, headStart: 0, phase: "playing", you: {}, players: [], doors: [{ id: "d1", open: true, locked: false }],
        items: [{ id: "i", type: "frontKey", x: 1, y: 0, z: 1 }], traps: [{ id: "t", x: 5, y: 0, z: 5, left: 50 }],
        exits: { chained: true, locked: true, frontOpen: false, fueled: false, carStarted: false, carPassengers: 0, carGone: false }, hideOcc: [], escaped: 0, need: 2, survivorsLeft: 3, objectives: {},
      } as any, 1);
      w.update(0.016, 1.2, new THREE.Vector3(15, 1.5, 11), true);
    }
  });
  it("avatar tüm animasyon durumlarını çalıştırır", async () => {
    const { ProceduralAvatar } = await import("@/client/game/avatar");
    for (const role of ["survivor", "hunter"] as const) {
      const a = new ProceduralAvatar(role, 1);
      for (const anim of ["idle", "walk", "sneak", "catch", "hit", "frozen", "blind", "interact", "pickup", "use", "trap", "hide", "unhide", "respawn", "escape", "down"] as const) for (let i = 0; i < 5; i++) a.update(0.03, anim, 3, false);
    }
  });
});
