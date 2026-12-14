"use client";
import { t } from "@/shared/strings";
import type { Quality, Settings } from "../settings";

function Slider({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return (
    <label className="block text-sm text-zinc-200">
      <span className="flex justify-between"><span>{label}</span><span className="text-zinc-400">{Math.round(value * 100) / 100}</span></span>
      <input type="range" className="mt-1 w-full accent-red-500" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}
function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-sm text-zinc-200">
      <span>{label}</span>
      <input type="checkbox" className="h-5 w-5 accent-red-500" checked={value} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export default function SettingsPanel({ settings, onChange, onClose }: { settings: Settings; onChange: (s: Settings) => void; onClose: () => void }) {
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => onChange({ ...settings, [k]: v });
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true">
      <div className="panel max-h-[92vh] w-full max-w-lg overflow-y-auto p-6">
        <h2 className="title-font mb-4 text-2xl text-red-200">{t("set.title")}</h2>
        <div className="space-y-4">
          <div>
            <div className="mb-1 text-sm text-zinc-200">{t("set.quality")}</div>
            <div className="grid grid-cols-3 gap-2">
              {(["low", "medium", "high"] as Quality[]).map((q) => (
                <button key={q} onClick={() => set("quality", q)} className={`btn ${settings.quality === q ? "btn-primary" : "btn-ghost"}`}>{t("set." + q)}</button>
              ))}
            </div>
            <p className="mt-1 text-xs text-zinc-400">{t("set.qualityNote")}</p>
          </div>
          <Slider label={t("set.sens")} value={settings.sensitivity} min={0.2} max={3} step={0.05} onChange={(v) => set("sensitivity", v)} />
          <Slider label={t("set.fov")} value={settings.fov} min={60} max={110} step={1} onChange={(v) => set("fov", v)} />
          <Slider label={t("set.master")} value={settings.master} min={0} max={1} step={0.05} onChange={(v) => set("master", v)} />
          <Slider label={t("set.music")} value={settings.music} min={0} max={1} step={0.05} onChange={(v) => set("music", v)} />
          <Slider label={t("set.sfx")} value={settings.sfx} min={0} max={1} step={0.05} onChange={(v) => set("sfx", v)} />
          <Slider label={t("set.amb")} value={settings.ambience} min={0} max={1} step={0.05} onChange={(v) => set("ambience", v)} />
          <Toggle label={t("set.reduceMotion")} value={settings.reduceMotion} onChange={(v) => set("reduceMotion", v)} />
          <Toggle label={t("set.reduceFx")} value={settings.reduceFx} onChange={(v) => set("reduceFx", v)} />
          <Toggle label={t("set.captions")} value={settings.captions} onChange={(v) => set("captions", v)} />
          <p className="text-xs text-zinc-500">{t("set.lang")}</p>
        </div>
        <button className="btn btn-primary mt-5 w-full" onClick={onClose}>{t("set.close")}</button>
      </div>
    </div>
  );
}
