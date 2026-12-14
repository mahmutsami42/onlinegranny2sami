"use client";
import type { Results } from "@/shared/protocol";
import { t } from "@/shared/strings";

export default function ResultsScreen({ results, youId, onRematch, onMenu }: { results: Results; youId: string; onRematch: () => void; onMenu: () => void }) {
  const me = results.players.find((p) => p.id === youId);
  const won = me?.role === results.winner;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/85 p-4" role="dialog" aria-modal="true">
      <div className="panel w-full max-w-2xl p-6 text-center">
        <p className="text-sm uppercase tracking-widest text-zinc-400">{t("res.title")}</p>
        <h2 className={`title-font mt-1 text-4xl ${results.winner === "survivor" ? "text-emerald-300" : "text-red-400"}`}>{t("res.win." + results.winner)}</h2>
        <p className="mt-1 text-zinc-300">{t("res.r." + results.reason)} {me && <b className={won ? "text-emerald-300" : "text-red-300"}>{won ? "✔" : "✖"}</b>}</p>
        <table className="mt-5 w-full text-left text-sm">
          <thead className="text-zinc-400"><tr><th className="p-2">{t("res.name")}</th><th>{t("res.role")}</th><th>{t("res.status")}</th><th>{t("res.lives")}</th><th>{t("res.catches")}</th></tr></thead>
          <tbody>
            {results.players.map((p) => (
              <tr key={p.id} className={`border-t border-white/10 ${p.id === youId ? "bg-white/5" : ""}`}>
                <td className="p-2 font-semibold">{p.name}</td>
                <td>{t("role." + p.role)}</td>
                <td>{p.role === "hunter" ? t("res.s.hunter") : p.escaped ? <span className="text-emerald-300">{t("res.s.escaped")}</span> : p.eliminated ? <span className="text-red-300">{t("res.s.eliminated")}</span> : t("res.s.alive")}</td>
                <td>{p.role === "hunter" ? "—" : p.lives}</td>
                <td>{p.catches}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-6 grid grid-cols-2 gap-3">
          <button className="btn btn-primary" onClick={onRematch}>{t("res.rematch")}</button>
          <button className="btn btn-ghost" onClick={onMenu}>{t("res.menu")}</button>
        </div>
      </div>
    </div>
  );
}
