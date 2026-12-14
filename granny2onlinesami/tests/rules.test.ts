import { describe, expect, it } from "vitest";
import {
  applyControl, canApplyControl, createRng, escapeRequirement, evaluateOutcome, hunterCount, noiseTtl, pickHunters, placeObjectives, trapPlacementStatus, validateTrapSpot,
} from "@/shared/rules";
import { ITEM_SPAWNS, SURVIVOR_SPAWNS, PASSAGES } from "@/shared/map";

const ids = ["a", "b", "c", "d"];
const base = { playerIds: ids, volunteers: [] as string[], hostPick: [] as string[], isPrivate: true, lastHunters: [] as string[] };

describe("rol seçimi", () => {
  it("klasik 1, çifte av 2 avcı", () => {
    expect(hunterCount("classic")).toBe(1);
    expect(hunterCount("double")).toBe(2);
    expect(pickHunters({ ...base, mode: "classic", select: "random", rng: createRng(1) })).toHaveLength(1);
    expect(pickHunters({ ...base, mode: "double", select: "random", rng: createRng(2) })).toHaveLength(2);
  });
  it("rastgele seçimde son avcı tekrar seçilmez (mümkünse)", () => {
    for (let s = 0; s < 50; s++) {
      const r = pickHunters({ ...base, mode: "classic", select: "random", lastHunters: ["a"], rng: createRng(s) });
      expect(r[0]).not.toBe("a");
      const d = pickHunters({ ...base, mode: "double", select: "random", lastHunters: ["a", "b"], rng: createRng(s) });
      expect(d.sort()).toEqual(["c", "d"]);
    }
  });
  it("gönüllü: yeterli yoksa rastgele doldurur", () => {
    const r = pickHunters({ ...base, mode: "double", select: "volunteer", volunteers: ["c"], rng: createRng(5) });
    expect(r).toContain("c"); expect(r).toHaveLength(2); expect(new Set(r).size).toBe(2);
    const one = pickHunters({ ...base, mode: "classic", select: "volunteer", volunteers: ["b", "d"], rng: createRng(5) });
    expect(["b", "d"]).toContain(one[0]);
  });
  it("ev sahibi seçimi sadece özel odada geçerli", () => {
    expect(pickHunters({ ...base, mode: "double", select: "host", hostPick: ["b", "d"], rng: createRng(1) }).sort()).toEqual(["b", "d"]);
    const pub = pickHunters({ ...base, isPrivate: false, mode: "classic", select: "host", hostPick: ["b"], rng: createRng(3) });
    expect(pub).toHaveLength(1);
  });
});

describe("kazanma koşulları", () => {
  it("3v1: en az 2 kaçış gerekir", () => {
    expect(escapeRequirement("classic")).toBe(2);
    expect(evaluateOutcome({ mode: "classic", escaped: 1, active: 2, timeUp: false })).toBeNull();
    expect(evaluateOutcome({ mode: "classic", escaped: 2, active: 1, timeUp: false })?.winner).toBe("survivor");
  });
  it("2v2: 1 kaçış yeter", () => {
    expect(evaluateOutcome({ mode: "double", escaped: 1, active: 1, timeUp: false })?.winner).toBe("survivor");
  });
  it("avcılar: herkes elendi veya süre doldu", () => {
    expect(evaluateOutcome({ mode: "classic", escaped: 0, active: 0, timeUp: false })?.winner).toBe("hunter");
    expect(evaluateOutcome({ mode: "classic", escaped: 1, active: 1, timeUp: true })?.winner).toBe("hunter");
    expect(evaluateOutcome({ mode: "double", escaped: 0, active: 2, timeUp: true })?.reason).toBe("time");
  });
});

describe("etkiler ve tuzaklar", () => {
  it("dondurma 2 sn, ardından 8 sn bağışıklık", () => {
    const s = { immuneUntil: 0, frozenUntil: 0, blindUntil: 0 };
    expect(applyControl(s, "freeze", 10)).toBe(true);
    expect(s.frozenUntil).toBe(12);
    expect(canApplyControl(s, 11)).toBe(false);
    expect(applyControl(s, "flash", 15)).toBe(false); // bağışık
    expect(canApplyControl(s, 20.1)).toBe(true);
    expect(applyControl(s, "flash", 20.1)).toBe(true);
    expect(s.blindUntil - 20.1).toBeCloseTo(5);
  });
  it("tuzak: 20 sn bekleme ve en çok 3 aktif", () => {
    expect(trapPlacementStatus({ lastPlacedAt: 0, active: 0 }, 5)).toBe("cooldown");
    expect(trapPlacementStatus({ lastPlacedAt: 0, active: 0 }, 20)).toBe("ok");
    expect(trapPlacementStatus({ lastPlacedAt: 0, active: 3 }, 100)).toBe("limit");
  });
  it("tuzak: doğma noktası, çıkış ve geçit ağzında reddedilir", () => {
    const s = SURVIVOR_SPAWNS[0];
    expect(validateTrapSpot(s.x + 0.5, s.y, s.z).ok).toBe(false);
    expect(validateTrapSpot(15, 0, 22.5).ok).toBe(false);
    const p = PASSAGES[0].a;
    expect(validateTrapSpot(p.x + 0.4, p.y, p.z).ok).toBe(false);
    expect(validateTrapSpot(21.5, 0, 15.0).ok).toBe(true);
  });
  it("gürültü işareti ömrü 2-3 sn", () => {
    expect(noiseTtl(0)).toBe(2); expect(noiseTtl(1)).toBe(3); expect(noiseTtl(0.5)).toBeCloseTo(2.5);
  });
});

describe("eşya dağıtımı", () => {
  it("her turda 4 zorunlu eşya, benzersiz noktalarda ve bölge başına en fazla 2", () => {
    for (let s = 0; s < 200; s++) {
      const p = placeObjectives(createRng(s));
      const pts = Object.values(p);
      expect(pts).toHaveLength(4);
      expect(new Set(pts.map((x) => x.id)).size).toBe(4);
      pts.forEach((x) => expect(ITEM_SPAWNS.some((i) => i.id === x.id)).toBe(true));
      const z: Record<string, number> = {};
      pts.forEach((x) => (z[x.zone] = (z[x.zone] ?? 0) + 1));
      expect(Math.max(...Object.values(z))).toBeLessThanOrEqual(2);
    }
  });
});
