"use client";
import { useState } from "react";
import { t } from "@/shared/strings";

export function HowTo({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/75 p-4" role="dialog" aria-modal="true">
      <div className="panel max-h-[90vh] w-full max-w-2xl overflow-y-auto p-6">
        <h2 className="title-font mb-3 text-2xl text-red-200">{t("how.title")}</h2>
        <ul className="space-y-2 text-sm leading-relaxed text-zinc-200">
          {["how.goal", "how.exit1", "how.exit2", "how.passages", "how.stealth", "how.hunter", "how.controls", "menu.noMic"].map((k) => (
            <li key={k} className="rounded bg-white/5 p-2">{t(k)}</li>
          ))}
        </ul>
        <button className="btn btn-primary mt-4 w-full" onClick={onClose}>{t("menu.close")}</button>
      </div>
    </div>
  );
}

export default function Menu({
  name, setName, busy, error, onCreate, onJoin, onQuick, onSettings, initialCode,
}: {
  name: string; setName: (n: string) => void; busy: boolean; error: string | null; initialCode: string;
  onCreate: () => void; onJoin: (code: string) => void; onQuick: () => void; onSettings: () => void;
}) {
  const [code, setCode] = useState(initialCode);
  const [how, setHow] = useState(false);
  return (
    <div className="menu-bg relative flex min-h-screen flex-col items-center">
      <div className="fog-layer" aria-hidden />
      <main className="relative z-10 flex w-full max-w-xl flex-1 flex-col items-center justify-center px-5 py-10">
        <h1 className="title-font glitch text-center text-5xl font-bold tracking-[0.12em] text-red-100 sm:text-6xl" data-text={t("app.title")}>{t("app.title")}</h1>
        <p className="title-font mt-1 text-center text-xl tracking-[0.5em] text-red-400 sm:text-2xl">{t("app.subtitle")}</p>
        <p className="mt-4 max-w-md text-center text-sm text-zinc-300">{t("app.tag")}</p>
        <div className="panel mt-8 w-full space-y-4 p-5">
          <label className="block text-sm text-zinc-300">
            {t("menu.name")}
            <input value={name} maxLength={16} onChange={(e) => setName(e.target.value)} placeholder={t("menu.namePh")} className="input mt-1" />
          </label>
          <button disabled={busy} onClick={onCreate} className="btn btn-primary w-full text-lg">{t("menu.create")}</button>
          <div className="flex gap-2">
            <input value={code} onChange={(e) => setCode(e.target.value.toUpperCase().slice(0, 5))} placeholder={t("menu.joinCode")} aria-label={t("menu.codeHint")} className="input flex-1 text-center tracking-[0.4em]" />
            <button disabled={busy || code.length < 4} onClick={() => onJoin(code)} className="btn btn-ghost">{t("menu.join")}</button>
          </div>
          <div className="text-center text-xs text-zinc-500">{t("menu.or")}</div>
          <button disabled={busy} onClick={onQuick} className="btn btn-ghost w-full">{t("menu.quick")}</button>
          {busy && <p className="text-center text-sm text-amber-300">{t("menu.connecting")}</p>}
          {error && <p role="alert" className="rounded bg-red-900/60 p-2 text-center text-sm text-red-100">{error}</p>}
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setHow(true)} className="btn btn-ghost">{t("menu.howto")}</button>
            <button onClick={onSettings} className="btn btn-ghost">{t("menu.settings")}</button>
          </div>
        </div>
        <p className="mt-4 max-w-md text-center text-xs text-zinc-500">{t("menu.noMic")}</p>
      </main>
      <footer className="relative z-10 w-full py-4 text-center text-sm tracking-wider text-zinc-400">{t("app.credit")}</footer>
      {how && <HowTo onClose={() => setHow(false)} />}
    </div>
  );
}
