"use client";
import { useState } from "react";
import { MAX_LIVES, MIN_LIVES } from "@/shared/constants";
import type { HunterSelect, LobbyState, Mode } from "@/shared/protocol";
import { t } from "@/shared/strings";
import type { Net } from "../network/net";

export default function Lobby({ lobby, net, onLeave }: { lobby: LobbyState; net: Net; onLeave: () => void }) {
  const [copied, setCopied] = useState("");
  const me = lobby.players.find((p) => p.id === lobby.youId);
  const isHost = !!me?.isHost;
  const s = lobby.settings;
  const hunterN = s.mode === "double" ? 2 : 1;
  const slots = [...lobby.players, ...Array(Math.max(0, 4 - lobby.players.length)).fill(null)] as (LobbyState["players"][number] | null)[];
  const canEdit = isHost && lobby.phase !== "countdown";
  const copy = async (text: string, tag: string) => {
    try { await navigator.clipboard.writeText(text); } catch { /* pano erişimi yok */ }
    setCopied(tag); setTimeout(() => setCopied(""), 1500);
  };
  const link = typeof window !== "undefined" ? `${window.location.origin}/?oda=${lobby.code}` : "";
  const togglePick = (id: string) => {
    if (!canEdit || s.hunterSelect !== "host") return;
    const cur = lobby.hostPick.includes(id) ? lobby.hostPick.filter((x) => x !== id) : [...lobby.hostPick, id].slice(-hunterN);
    net.send({ t: "pick", ids: cur });
  };
  const Opt = ({ active, disabled, onClick, children }: { active: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) => (
    <button disabled={disabled} onClick={onClick} className={`btn ${active ? "btn-primary" : "btn-ghost"} disabled:opacity-50`}>{children}</button>
  );
  return (
    <div className="menu-bg relative min-h-screen">
      <div className="fog-layer" aria-hidden />
      <div className="relative z-10 mx-auto max-w-5xl px-4 py-8">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="title-font text-3xl text-red-100">{t("lobby.title")} <span className="ml-2 rounded bg-black/60 px-3 py-1 font-mono text-3xl tracking-[0.3em] text-amber-300">{lobby.code}</span></h1>
            <p className="mt-1 text-sm text-zinc-400">{lobby.isPrivate ? t("lobby.private") : t("lobby.public")}</p>
          </div>
          <div className="flex gap-2">
            <button className="btn btn-ghost" onClick={() => copy(lobby.code, "code")}>{copied === "code" ? t("lobby.copied") : t("lobby.copy")}</button>
            <button className="btn btn-ghost" onClick={() => copy(link, "link")}>{copied === "link" ? t("lobby.copied") : t("lobby.copyLink")}</button>
          </div>
        </header>
        <div className="grid gap-5 md:grid-cols-2">
          <section className="panel p-4">
            <h2 className="mb-3 text-lg text-zinc-200">{t("lobby.players")} ({lobby.players.length}/4)</h2>
            {s.hunterSelect === "host" && isHost && <p className="mb-2 text-xs text-amber-300">{t("lobby.pickHint")}</p>}
            <ul className="space-y-2">
              {slots.map((p, i) => p ? (
                <li key={p.id} onClick={() => togglePick(p.id)}
                  className={`flex items-center justify-between rounded-lg border p-3 ${p.id === lobby.youId ? "border-red-400/60" : "border-white/10"} ${lobby.hostPick.includes(p.id) ? "bg-red-900/50" : "bg-white/5"} ${canEdit && s.hunterSelect === "host" ? "cursor-pointer hover:bg-white/10" : ""}`}>
                  <div>
                    <div className="font-semibold text-zinc-100">{p.name}{p.id === lobby.youId && <span className="ml-2 text-xs text-red-300">({t("role.you")})</span>}</div>
                    <div className="mt-1 flex flex-wrap gap-1 text-[11px]">
                      {p.isHost && <span className="rounded bg-amber-700/70 px-1.5 py-0.5">👑 {t("lobby.host")}</span>}
                      {p.isDummy && <span className="rounded bg-zinc-700 px-1.5 py-0.5">{t("lobby.dummyTag")}</span>}
                      {p.volunteer && <span className="rounded bg-purple-800/70 px-1.5 py-0.5">🙋 {t("lobby.volunteer")}</span>}
                      {lobby.hostPick.includes(p.id) && <span className="rounded bg-red-700/80 px-1.5 py-0.5">🔪 {t("lobby.hunterPick")}</span>}
                      {!p.connected && <span className="rounded bg-zinc-700 px-1.5 py-0.5">{t("lobby.offline")}</span>}
                    </div>
                  </div>
                  <span className={`rounded px-2 py-1 text-xs font-semibold ${p.ready ? "bg-emerald-700/80 text-emerald-50" : "bg-zinc-700 text-zinc-300"}`}>{p.ready ? t("lobby.ready") : t("lobby.notReady")}</span>
                </li>
              ) : (
                <li key={`e${i}`} className="rounded-lg border border-dashed border-white/10 p-3 text-sm text-zinc-500">{t("lobby.empty")}</li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-zinc-400">{lobby.players.length < 4 ? t("lobby.waiting") : t("lobby.allReady")}</p>
          </section>
          <section className="panel space-y-4 p-4">
            <h2 className="text-lg text-zinc-200">{t("lobby.settings")} {!isHost && <span className="ml-2 text-xs text-zinc-500">{t("lobby.hostOnly")}</span>}</h2>
            <div>
              <div className="mb-1 text-sm text-zinc-300">{t("lobby.mode")}</div>
              <div className="grid grid-cols-2 gap-2">
                {(["classic", "double"] as Mode[]).map((m) => <Opt key={m} active={s.mode === m} disabled={!canEdit} onClick={() => net.send({ t: "settings", settings: { mode: m } })}>{t("lobby." + m)}</Opt>)}
              </div>
              <p className="mt-2 rounded bg-black/40 p-2 text-sm text-zinc-300">{t(s.mode === "double" ? "lobby.modeInfoDouble" : "lobby.modeInfoClassic")}</p>
            </div>
            <div>
              <div className="mb-1 text-sm text-zinc-300">{t("lobby.select")}</div>
              <div className="grid grid-cols-3 gap-2">
                {(["random", "volunteer", "host"] as HunterSelect[]).map((h) => (
                  <Opt key={h} active={s.hunterSelect === h} disabled={!canEdit || (h === "host" && !lobby.isPrivate)} onClick={() => net.send({ t: "settings", settings: { hunterSelect: h } })}>
                    {t(h === "host" ? "lobby.hostPick" : "lobby." + h)}
                  </Opt>
                ))}
              </div>
              <p className="mt-2 text-xs text-zinc-400">{t(s.hunterSelect === "random" ? "lobby.selRandom" : s.hunterSelect === "volunteer" ? "lobby.selVolunteer" : "lobby.selHost")}{!lobby.isPrivate && ` (${t("lobby.hostPick")}: ${t("lobby.privateOnly")})`}</p>
            </div>
            <div>
              <label className="block text-sm text-zinc-300">
                {t("lobby.lives")}: <b className="text-red-300">{s.lives}</b> {!lobby.isPrivate && <span className="text-xs text-zinc-500">({t("lobby.privateOnly")})</span>}
                <input type="range" min={MIN_LIVES} max={MAX_LIVES} step={1} value={s.lives} disabled={!canEdit || !lobby.isPrivate} className="mt-1 w-full accent-red-500"
                  onChange={(e) => net.send({ t: "settings", settings: { lives: Number(e.target.value) } })} />
              </label>
            </div>
            <p className="rounded bg-black/40 p-2 text-xs text-zinc-400">{t("lobby.rules")}</p>
          </section>
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button onClick={() => net.send({ t: "ready", ready: !me?.ready })} className={`btn text-lg ${me?.ready ? "btn-ghost" : "btn-primary"}`}>{me?.ready ? t("lobby.unready") : t("lobby.setReady")}</button>
          {s.hunterSelect === "volunteer" && <button onClick={() => net.send({ t: "volunteer", volunteer: !me?.volunteer })} className={`btn ${me?.volunteer ? "btn-primary" : "btn-ghost"}`}>{me?.volunteer ? t("lobby.volunteerOn") : t("lobby.volunteerBtn")}</button>}
          {isHost && lobby.isPrivate && lobby.players.length < 4 && <button onClick={() => net.send({ t: "dummy" })} title={t("lobby.dummyHint")} className="btn btn-ghost">🧪 {t("lobby.dummy")}</button>}
          <button onClick={onLeave} className="btn btn-ghost ml-auto">{t("lobby.leave")}</button>
        </div>
      </div>
      {lobby.phase === "countdown" && (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/80">
          <div className="text-center">
            <div className="title-font text-2xl text-zinc-300">{t("lobby.countdown")}</div>
            <div className="title-font text-9xl text-red-500">{lobby.countdown}</div>
          </div>
        </div>
      )}
    </div>
  );
}
