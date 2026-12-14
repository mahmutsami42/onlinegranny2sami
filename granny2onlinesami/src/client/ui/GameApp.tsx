"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { LobbyState, Results, Role } from "@/shared/protocol";
import { t } from "@/shared/strings";
import { Net } from "../network/net";
import { DEFAULT_SETTINGS, loadName, loadSettings, saveName, saveSettings, type Settings } from "../settings";
import GameView from "./GameView";
import Lobby from "./Lobby";
import Menu from "./Menu";
import ResultsScreen from "./Results";
import SettingsPanel from "./SettingsPanel";

export default function GameApp() {
  const [screen, setScreen] = useState<"menu" | "lobby" | "game">("menu");
  const [lobby, setLobby] = useState<LobbyState | null>(null);
  const [role, setRole] = useState<Role>("survivor");
  const [results, setResults] = useState<Results | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setNameState] = useState("");
  const [settings, setSettingsState] = useState<Settings>(DEFAULT_SETTINGS);
  const [showSettings, setShowSettings] = useState(false);
  const [initialCode, setInitialCode] = useState("");
  const netRef = useRef<Net | null>(null);
  const [net, setNet] = useState<Net | null>(null);
  const screenRef = useRef(screen); screenRef.current = screen;

  useEffect(() => {
    setSettingsState(loadSettings()); setNameState(loadName());
    const c = new URLSearchParams(window.location.search).get("oda"); if (c) setInitialCode(c.toUpperCase().slice(0, 5));
  }, []);
  const setName = (n: string) => { setNameState(n); saveName(n); };
  const setSettings = (s: Settings) => { setSettingsState(s); saveSettings(s); };
  const flashError = useCallback((m: string) => { setError(m); setTimeout(() => setError(null), 4000); }, []);

  const ensureNet = useCallback(async (): Promise<Net> => {
    if (netRef.current && netRef.current.status !== "lost") return netRef.current;
    const n = new Net();
    n.on((m) => {
      switch (m.t) {
        case "lobby":
          setLobby(m.lobby);
          if (!m.lobby) setScreen("menu");
          else if (m.lobby.phase === "lobby" || m.lobby.phase === "countdown") { if (screenRef.current !== "lobby") { setResults(null); setScreen("lobby"); } }
          break;
        case "start": setRole(m.role); setResults(null); setScreen("game"); break;
        case "results": setResults(m); break;
        case "error": flashError(t(m.message)); setBusy(false); break;
      }
    });
    await n.connect(name || "Oyuncu");
    netRef.current = n; setNet(n);
    return n;
  }, [name, flashError]);

  const run = async (fn: (n: Net) => void) => {
    setBusy(true);
    try { const n = await ensureNet(); fn(n); } catch { flashError(t("err.lost")); }
    setTimeout(() => setBusy(false), 500);
  };
  const nm = () => (name.trim() || "Oyuncu");
  const leave = () => { net?.send({ t: "leave" }); setResults(null); setScreen("menu"); setLobby(null); };

  return (
    <>
      {screen === "menu" && (
        <Menu name={name} setName={setName} busy={busy} error={error} initialCode={initialCode}
          onCreate={() => run((n) => n.send({ t: "create", name: nm(), isPrivate: true }))}
          onJoin={(code) => run((n) => n.send({ t: "join", code, name: nm() }))}
          onQuick={() => run((n) => n.send({ t: "quick", name: nm() }))}
          onSettings={() => setShowSettings(true)} />
      )}
      {screen === "lobby" && lobby && net && <Lobby lobby={lobby} net={net} onLeave={leave} />}
      {screen === "game" && net && <GameView net={net} role={role} settings={settings} onSettings={setSettings} onLeave={leave} />}
      {screen === "game" && results && net && lobby && (
        <ResultsScreen results={results} youId={lobby.youId} onRematch={() => net.send({ t: "rematch" })} onMenu={leave} />
      )}
      {error && screen !== "menu" && <div className="fixed left-1/2 top-4 z-[70] -translate-x-1/2 rounded bg-red-800 px-4 py-2 text-sm">{error}</div>}
      {showSettings && screen !== "game" && <SettingsPanel settings={settings} onChange={setSettings} onClose={() => setShowSettings(false)} />}
    </>
  );
}
