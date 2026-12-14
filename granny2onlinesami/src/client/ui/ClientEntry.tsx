"use client";
import dynamic from "next/dynamic";

const GameApp = dynamic(() => import("./GameApp"), { ssr: false, loading: () => <div className="grid min-h-screen place-items-center text-zinc-400">Yükleniyor…</div> });
export default function ClientEntry() { return <GameApp />; }
