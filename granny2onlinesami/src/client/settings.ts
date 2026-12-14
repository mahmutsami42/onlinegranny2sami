export type Quality = "low" | "medium" | "high";
export interface Settings {
  quality: Quality; sensitivity: number; fov: number;
  master: number; music: number; sfx: number; ambience: number;
  reduceMotion: boolean; reduceFx: boolean; captions: boolean;
}
export const DEFAULT_SETTINGS: Settings = {
  quality: "medium", sensitivity: 1, fov: 78, master: 0.8, music: 0.5, sfx: 0.9, ambience: 0.7, reduceMotion: false, reduceFx: false, captions: true,
};
const KEY = "hollow-house-settings-v1";
export function loadSettings(): Settings {
  if (typeof localStorage === "undefined") return DEFAULT_SETTINGS;
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return DEFAULT_SETTINGS; }
}
export function saveSettings(s: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* yok say */ }
}
export function loadName(): string { try { return localStorage.getItem("hollow-house-name") ?? ""; } catch { return ""; } }
export function saveName(n: string) { try { localStorage.setItem("hollow-house-name", n); } catch { /* yok say */ } }
