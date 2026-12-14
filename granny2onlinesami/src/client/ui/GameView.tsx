"use client";
import { useEffect, useRef, useState } from "react";
import { TRAP_COOLDOWN, TRAP_MAX_ACTIVE } from "@/shared/constants";
import { floorOf } from "@/shared/map";
import type { FloorId, ObjectiveItem, Role } from "@/shared/protocol";
import { t } from "@/shared/strings";
import { Engine, type HudState } from "../game/engine";
import type { Net } from "../network/net";
import type { Settings } from "../settings";
import HouseMap from "./HouseMap";
import SettingsPanel from "./SettingsPanel";

const ICON: Record<string, string> = { frontKey: "🔑", boltCutters: "✂️", carKey: "🗝️", fuelCan: "⛽", freeze: "❄️", flash: "⚡" };
const OBJ: ObjectiveItem[] = ["frontKey", "boltCutters", "carKey", "fuelCan"];
const TABS: FloorId[] = ["G", "U", "B", "A", "garden"];
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export default function GameView({ net, role, settings, onSettings, onLeave }: { net: Net; role: Role; settings: Settings; onSettings: (s: Settings) => void; onLeave: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [engine, setEngine] = useState<Engine | null>(null);
  const [hud, setHud] = useState<HudState | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<FloorId | "auto">("auto");
  const settingsRef = useRef(settings); settingsRef.current = settings;

  useEffect(() => {
    const cv = canvasRef.current; if (!cv) return;
    let e: Engine | null = null;
    try { e = new Engine(cv, net, role, settingsRef.current); } catch (ex) { setErr(String(ex)); return; }
    e.onHud = setHud; setEngine(e);
    return () => { e?.dispose(); setEngine(null); };
  }, [net, role]);
  useEffect(() => { engine?.applySettings(settings); }, [engine, settings]);
  useEffect(() => { if (engine) engine.overlay = showSettings; }, [engine, showSettings]);

  const snap = hud?.snap ?? null; const you = snap?.you;
  const hunter = role === "hunter";
  const myFloor: FloorId = you ? floorOf(you.x, you.y, you.z) : "G";
  const floor: FloorId = tab === "auto" ? myFloor : tab;
  const noises = engine && hunter ? engine.getNoises() : [];
  const floorCount = (f: FloorId) => noises.filter((n) => n.floor === f).length;

  const status = (k: ObjectiveItem) => {
    if (!snap || !you) return "obj.unknown";
    const ex = snap.exits;
    const used = k === "boltCutters" ? !ex.chained : k === "frontKey" ? !ex.locked : k === "fuelCan" ? ex.fueled : ex.carStarted;
    if (used) return "obj.used";
    if (you.inv.includes(k)) return "obj.you";
    return snap.objectives[k] ? "obj.team" : "obj.unknown";
  };

  if (err) return <div className="grid min-h-screen place-items-center p-6 text-center text-red-200">WebGL başlatılamadı: {err}<button className="btn btn-ghost ml-4" onClick={onLeave}>{t("game.leave")}</button></div>;

  const menuOpen = !!hud && !hud.locked && !showSettings;
  const big = hud?.showMap;
  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-black">
      <canvas ref={canvasRef} className="h-full w-full" />
      {!snap && <div className="absolute inset-0 grid place-items-center bg-black text-xl text-zinc-300">Yükleniyor…</div>}
      {hud && snap && you && (
        <>
          {/* Nişangâh */}
          {you.state === "alive" && <div className="pointer-events-none absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/70" />}
          {/* Üst bilgi */}
          <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 text-center">
            <div className="title-font rounded bg-black/55 px-4 py-1 text-3xl tabular-nums text-zinc-100">{fmt(snap.time)}</div>
            {snap.headStart > 0 && <div className="mt-1 rounded bg-amber-700/80 px-3 py-1 text-sm font-semibold">{t(hunter ? "hud.headStartHunter" : "hud.headStart")}: {Math.ceil(snap.headStart)}s</div>}
          </div>
          <div className="pointer-events-none absolute right-3 top-3 space-y-1 rounded bg-black/50 px-3 py-2 text-right text-sm text-zinc-200">
            <div>{t("hud.escaped")}: <b>{snap.escaped}</b>/{snap.need} {t("hud.need")}</div>
            <div>{t("hud.left")}: <b>{snap.survivorsLeft}</b></div>
            <div className="text-xs text-zinc-500">{hud.rtt}ms • {hud.fps}fps</div>
          </div>
          {/* Toast'lar */}
          <div className="pointer-events-none absolute left-1/2 top-24 flex -translate-x-1/2 flex-col items-center gap-1">
            {hud.toasts.map((x) => <div key={x.id} className={`rounded px-3 py-1 text-sm font-semibold ${x.tone === "good" ? "bg-emerald-800/90" : x.tone === "bad" ? "bg-red-800/90" : x.tone === "warn" ? "bg-amber-800/90" : "bg-zinc-800/90"}`}>{x.text}</div>)}
          </div>
          <div className="pointer-events-none absolute left-3 top-3 space-y-1 text-xs text-zinc-300">
            {hud.pingLabels.map((p) => <div key={p.id} className="rounded bg-black/55 px-2 py-1">📍 {p.text}</div>)}
          </div>
          {/* Altyazılar */}
          <div className="pointer-events-none absolute bottom-24 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1">
            {hud.captions.map((c) => <div key={c.id} className="rounded bg-black/70 px-3 py-0.5 text-sm text-zinc-100">{c.text}</div>)}
          </div>
          {/* Etkileşim istemi + eylem çubuğu */}
          <div className="pointer-events-none absolute left-1/2 top-[58%] -translate-x-1/2 text-center">
            {you.action ? (
              <div className="w-64">
                <div className="mb-1 text-sm text-zinc-100">{t(you.action.label)}</div>
                <div className="h-2 overflow-hidden rounded bg-black/70"><div className="h-full bg-red-500" style={{ width: `${you.action.progress * 100}%` }} /></div>
              </div>
            ) : you.prompt && you.state === "alive" ? (
              <div className="inline-flex items-center gap-2 rounded bg-black/70 px-3 py-1.5 text-zinc-100"><kbd className="rounded bg-white/90 px-1.5 text-sm font-bold text-black">E</kbd>{t(you.prompt.label)}</div>
            ) : null}
          </div>
          {/* Durum rozetleri */}
          <div className="pointer-events-none absolute left-1/2 top-[70%] flex -translate-x-1/2 gap-2 text-sm font-bold">
            {you.slow > 0 && <span className="rounded bg-amber-700 px-2 py-1">🐌 {t("hud.slowed")} {you.slow.toFixed(1)}s</span>}
            {you.protect && <span className="rounded bg-sky-700 px-2 py-1">🛡 {t("hud.protected")}</span>}
            {you.frozen > 0 && <span className="rounded bg-cyan-600 px-2 py-1">❄ {t("hud.frozen")}</span>}
            {you.blind > 0 && <span className="rounded bg-yellow-600 px-2 py-1">👁 {t("hud.blind")}</span>}
            {you.immune > 0 && you.frozen <= 0 && you.blind <= 0 && hunter && <span className="rounded bg-zinc-700 px-2 py-1">{t("hud.immune")} {Math.ceil(you.immune)}s</span>}
            {you.hidden && <span className="rounded bg-zinc-700 px-2 py-1">{t("hud.hidden")}</span>}
          </div>
          {/* Hayatta kalan HUD */}
          {!hunter && (
            <>
              <div className="pointer-events-none absolute bottom-3 left-3 space-y-2">
                <div className="rounded bg-black/60 px-3 py-2 text-lg">{t("hud.lives")}: {Array.from({ length: Math.max(0, you.lives) }, () => "❤️").join(" ") || "—"}</div>
                <div className="rounded bg-black/60 p-2 text-xs text-zinc-200">
                  <div className="mb-1 font-semibold">{t("hud.objectives")}</div>
                  {OBJ.map((k) => { const s = status(k); return <div key={k} className={s === "obj.used" ? "text-emerald-300 line-through" : s === "obj.you" ? "text-amber-300" : ""}>{ICON[k]} {t("item." + k)} — {t(s)}</div>; })}
                </div>
              </div>
              <div className="pointer-events-none absolute bottom-3 left-1/2 flex -translate-x-1/2 items-end gap-2">
                {[0, 1].map((i) => <div key={i} className="grid h-14 w-14 place-items-center rounded-lg border border-white/25 bg-black/60 text-2xl" title={you.inv[i] ? t("item." + you.inv[i]) : t("hud.empty")}>{you.inv[i] ? ICON[you.inv[i]] : ""}</div>)}
                <div className="grid h-14 w-16 place-items-center rounded-lg border border-purple-400/50 bg-black/60 text-center" title={t("hud.bonus")}>
                  <div className="text-2xl">{you.bonus ? ICON[you.bonus] : ""}</div><div className="-mt-1 text-[10px] text-purple-300">{t("hud.bonus")}</div>
                </div>
              </div>
            </>
          )}
          {/* Avcı HUD */}
          {hunter && (
            <>
              <div className="pointer-events-none absolute bottom-3 left-3 w-60 space-y-2">
                <div className="rounded bg-black/60 p-2 text-sm">
                  <div className="flex justify-between"><span>{t("hud.trap")} (T)</span><b className={you.trapCooldown > 0 ? "text-amber-300" : "text-emerald-300"}>{you.trapCooldown > 0 ? `${you.trapCooldown.toFixed(0)}s` : t("hud.trapReady")}</b></div>
                  <div className="mt-1 h-2 overflow-hidden rounded bg-zinc-800"><div className="h-full bg-red-500" style={{ width: `${(1 - you.trapCooldown / TRAP_COOLDOWN) * 100}%` }} /></div>
                  <div className="mt-1 text-xs text-zinc-300">{t("hud.trapsActive")}: {you.trapsActive}/{TRAP_MAX_ACTIVE} {hud.trapValid === false ? "🔴" : hud.trapValid ? "🟢" : ""}</div>
                </div>
              </div>
              {!big && (
                <div className="absolute bottom-3 right-3 w-[272px] rounded bg-black/60 p-2">
                  <div className="mb-1 flex items-center justify-between text-xs text-zinc-300"><b>{t("hud.hunterMap")}</b><span className="text-zinc-500">{t("hud.noiseHint")}</span></div>
                  <div className="mb-1 flex flex-wrap gap-1">
                    <button className={`rounded px-1.5 py-0.5 text-[11px] ${tab === "auto" ? "bg-red-700" : "bg-zinc-700"}`} onClick={() => setTab("auto")}>{t("hud.floorAuto")}</button>
                    {TABS.map((f) => <button key={f} className={`relative rounded px-1.5 py-0.5 text-[11px] ${floor === f && tab !== "auto" ? "bg-red-700" : "bg-zinc-700"}`} onClick={() => setTab(f)}>{t("floor." + f)}{floorCount(f) > 0 && <span className="ml-1 inline-block h-2 w-2 rounded-full bg-orange-400" />}</button>)}
                  </div>
                  <HouseMap engine={engine} floor={floor} size={256} hunter />
                </div>
              )}
            </>
          )}
          {/* Tab: büyük harita / hedefler */}
          {big && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/55">
              <div className="rounded-xl border border-white/15 bg-black/80 p-4">
                <div className="mb-2 flex items-center justify-between"><b className="text-zinc-100">{t(hunter ? "hud.hunterMap" : "hud.objMap")}</b><span className="text-xs text-zinc-400">{t(hunter ? "hud.mapNote" : "hud.objNote")}</span></div>
                <div className="mb-2 flex gap-1">{TABS.map((f) => <span key={f} className={`rounded px-2 py-0.5 text-xs ${floor === f ? "bg-red-700" : "bg-zinc-700"}`}>{t("floor." + f)}{hunter && floorCount(f) > 0 ? " •" : ""}</span>)}</div>
                <div className="flex gap-4">
                  <HouseMap engine={engine} floor={floor} size={640} hunter={hunter} />
                  {!hunter && (
                    <div className="w-64 space-y-2 text-sm text-zinc-200">
                      <div className="font-semibold">{t("hud.objectives")}</div>
                      {OBJ.map((k) => <div key={k}>{ICON[k]} {t("item." + k)} — <span className="text-amber-300">{t(status(k))}</span></div>)}
                      <div className="mt-3 font-semibold">{t("obj.exits")}</div>
                      <div>🚪 {t("obj.door")}: {t("obj.chain")} {snap.exits.chained ? "⛓" : t("obj.chainCut")} • {t("obj.locked")} {snap.exits.locked ? "🔒" : t("obj.unlocked")}</div>
                      <div>🚗 {t("obj.car")}: {t("obj.fuel")} {snap.exits.fueled ? t("obj.fueled") : "—"} • {t("obj.engine")} {snap.exits.carStarted ? t("obj.running") : "—"}</div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
          {/* Ping çarkı */}
          {hud.wheelOpen && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <div className="relative h-64 w-64 rounded-full border border-white/20 bg-black/65">
                {([["right", "exit", 0, "3"], ["down", "help", 1, "2"], ["left", "danger", 2, "4"], ["up", "item", 3, "1"]] as const).map(([pos, kind, idx, key]) => (
                  <div key={kind} className={`absolute grid place-items-center rounded-lg px-3 py-2 text-sm font-bold ${hud.wheelSel === idx ? "bg-red-600 text-white" : "bg-zinc-800/90 text-zinc-200"} ${pos === "right" ? "right-2 top-1/2 -translate-y-1/2" : pos === "left" ? "left-2 top-1/2 -translate-y-1/2" : pos === "up" ? "left-1/2 top-3 -translate-x-1/2" : "bottom-3 left-1/2 -translate-x-1/2"}`}>
                    {t("ping." + kind)} <span className="text-[10px] opacity-60">({key})</span>
                  </div>
                ))}
                <div className="absolute inset-0 grid place-items-center text-center text-[11px] text-zinc-400"><span className="px-16">{t("ping.wheelHint")}</span></div>
              </div>
            </div>
          )}
          {/* Yeniden doğma / eleme / kaçış */}
          {you.state === "respawning" && (
            <div className="absolute inset-0 grid place-items-center bg-black/85 text-center">
              <div><div className="title-font text-3xl text-red-300">{t("hud.respawn")}</div><div className="title-font text-8xl text-white">{Math.ceil(you.respawnLeft)}</div><div className="text-zinc-400">{t("hud.respawnIn")} • {t("hud.lives")}: {you.lives}</div></div>
            </div>
          )}
          {(you.state === "eliminated" || you.state === "escaped") && (
            <div className="pointer-events-none absolute inset-x-0 bottom-24 text-center">
              <div className={`title-font text-3xl ${you.state === "escaped" ? "text-emerald-300" : "text-red-300"}`}>{t(you.state === "escaped" ? "hud.escapedYou" : "hud.eliminated")}</div>
              <div className="text-sm text-zinc-300">{t("hud.spectating")} — {t("hud.spectateHint")}</div>
            </div>
          )}
        </>
      )}
      {/* Menü (oyun duraklamaz) */}
      {menuOpen && (
        <div className="absolute inset-0 z-40 grid place-items-center bg-black/65 p-4">
          <div className="panel w-full max-w-sm space-y-3 p-5 text-center">
            <h2 className="title-font text-2xl text-red-200">{snap ? t("game.paused") : t("game.clickStart")}</h2>
            <p className="text-xs text-amber-200/80">{t("game.onlineNote")}</p>
            <p className="text-sm text-zinc-300">{t(hunter ? "game.youHunter" : "game.youSurvivor")}</p>
            <button className="btn btn-primary w-full" onClick={() => engine?.lock()}>{t("game.resume")}</button>
            <button className="btn btn-ghost w-full" onClick={() => setShowSettings(true)}>{t("game.settings")}</button>
            <button className="btn btn-ghost w-full" onClick={onLeave}>{t("game.leave")}</button>
            <p className="text-[11px] text-zinc-500">{t("how.controls")}</p>
          </div>
        </div>
      )}
      {showSettings && <SettingsPanel settings={settings} onChange={onSettings} onClose={() => setShowSettings(false)} />}
      {net.status === "connecting" && <div className="absolute left-1/2 top-16 -translate-x-1/2 rounded bg-amber-700 px-3 py-1 text-sm">{t("hud.reconnecting")}</div>}
    </div>
  );
}
