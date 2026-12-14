// Prosedürel 3B ses motoru (Web Audio). Harici ses dosyası gerekmez; değiştirme hattı için public/assets/audio/manifest.json.
import type { SoundKind } from "@/shared/protocol";
import type { Settings } from "../settings";

type AC = AudioContext;

export class AudioEngine {
  ctx: AC | null = null;
  private master!: GainNode; private musicG!: GainNode; private sfxG!: GainNode; private ambG!: GainNode;
  private noise!: AudioBuffer;
  private active = 0;
  private overrides: Partial<Record<SoundKind, AudioBuffer>> = {};
  private thunderTimer: ReturnType<typeof setTimeout> | null = null;
  private started = false;

  /** Tarayıcı otomatik oynatma kuralları: yalnızca kullanıcı tıklamasından sonra çağrılmalı. */
  async init(s: Settings) {
    if (this.ctx) { await this.ctx.resume(); this.setVolumes(s); return; }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctor();
    this.ctx = ctx;
    this.master = ctx.createGain(); this.musicG = ctx.createGain(); this.sfxG = ctx.createGain(); this.ambG = ctx.createGain();
    const comp = ctx.createDynamicsCompressor();
    this.musicG.connect(this.master); this.sfxG.connect(this.master); this.ambG.connect(this.master);
    this.master.connect(comp); comp.connect(ctx.destination);
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.setVolumes(s);
    await ctx.resume();
    this.startAmbience();
    void this.loadOverrides();
  }
  setVolumes(s: Settings) {
    if (!this.ctx) return;
    this.master.gain.value = s.master; this.musicG.gain.value = s.music * 0.5; this.sfxG.gain.value = s.sfx; this.ambG.gain.value = s.ambience * 0.6;
  }
  /** public/assets/audio/manifest.json içinde dosya verilmişse prosedürel sesin yerine kullanılır. */
  private async loadOverrides() {
    try {
      const r = await fetch("/assets/audio/manifest.json");
      if (!r.ok) return;
      const m = (await r.json()) as { sounds?: Record<string, string | null> };
      for (const [k, url] of Object.entries(m.sounds ?? {})) {
        if (!url || !this.ctx) continue;
        const res = await fetch(url);
        if (!res.ok) continue;
        this.overrides[k as SoundKind] = await this.ctx.decodeAudioData(await res.arrayBuffer());
      }
    } catch { /* isteğe bağlı */ }
  }

  setListener(x: number, y: number, z: number, yaw: number, pitch: number) {
    const c = this.ctx; if (!c) return;
    const l = c.listener;
    const fx = -Math.sin(yaw) * Math.cos(pitch), fy = Math.sin(pitch), fz = -Math.cos(yaw) * Math.cos(pitch);
    if (l.positionX) {
      l.positionX.value = x; l.positionY.value = y; l.positionZ.value = z;
      l.forwardX.value = fx; l.forwardY.value = fy; l.forwardZ.value = fz; l.upX.value = 0; l.upY.value = 1; l.upZ.value = 0;
    } else { l.setPosition(x, y, z); l.setOrientation(fx, fy, fz, 0, 1, 0); }
  }

  // ---- yardımcılar ----
  private env(g: GainNode, t: number, peak: number, dur: number, attack = 0.005) {
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  }
  private burst(dest: AudioNode, t: number, o: { f: number; q?: number; dur: number; gain: number; type?: BiquadFilterType; f2?: number; at?: number }) {
    const c = this.ctx!;
    const src = c.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const fl = c.createBiquadFilter(); fl.type = o.type ?? "bandpass"; fl.frequency.setValueAtTime(o.f, t); fl.Q.value = o.q ?? 1;
    if (o.f2) fl.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
    const g = c.createGain(); this.env(g, t, o.gain, o.dur, o.at);
    src.connect(fl); fl.connect(g); g.connect(dest);
    src.start(t, Math.random() * 1.5); src.stop(t + o.dur + 0.05);
  }
  private tone(dest: AudioNode, t: number, o: { f: number; f2?: number; dur: number; gain: number; type?: OscillatorType; at?: number; vib?: number }) {
    const c = this.ctx!;
    const os = c.createOscillator(); os.type = o.type ?? "sine"; os.frequency.setValueAtTime(o.f, t);
    if (o.f2) os.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
    if (o.vib) { const lfo = c.createOscillator(); lfo.frequency.value = 7; const lg = c.createGain(); lg.gain.value = o.vib; lfo.connect(lg); lg.connect(os.frequency); lfo.start(t); lfo.stop(t + o.dur + 0.05); }
    const g = c.createGain(); this.env(g, t, o.gain, o.dur, o.at);
    os.connect(g); g.connect(dest); os.start(t); os.stop(t + o.dur + 0.05);
  }

  private synth(kind: SoundKind, d: AudioNode) {
    const c = this.ctx!; const t = c.currentTime + 0.005;
    const B = (o: Parameters<AudioEngine["burst"]>[2], dt = 0) => this.burst(d, t + dt, o);
    const T = (o: Parameters<AudioEngine["tone"]>[2], dt = 0) => this.tone(d, t + dt, o);
    switch (kind) {
      case "step_wood": B({ f: 520, q: 1.2, dur: 0.1, gain: 0.7 }); T({ f: 95, f2: 55, dur: 0.1, gain: 0.6 }); break;
      case "step_tile": B({ f: 2400, q: 1.5, dur: 0.05, gain: 0.5 }); T({ f: 160, dur: 0.05, gain: 0.3 }); break;
      case "step_concrete": B({ f: 1100, q: 0.8, dur: 0.08, gain: 0.55 }); T({ f: 80, f2: 50, dur: 0.09, gain: 0.5 }); break;
      case "step_carpet": B({ f: 300, type: "lowpass", dur: 0.12, gain: 0.35 }); break;
      case "step_grass": B({ f: 3600, q: 0.5, dur: 0.15, gain: 0.3, at: 0.04 }); break;
      case "step_gravel": for (let i = 0; i < 4; i++) B({ f: 4500 + i * 400, q: 0.7, dur: 0.05, gain: 0.45 }, i * 0.035); break;
      case "step_soil": B({ f: 450, type: "lowpass", dur: 0.18, gain: 0.5, at: 0.02 }); T({ f: 220, f2: 70, dur: 0.14, gain: 0.25 }); break;
      case "step_glass": for (let i = 0; i < 5; i++) { B({ f: 6500, type: "highpass", dur: 0.05, gain: 0.5 }, i * 0.025); T({ f: 3000 + i * 700, dur: 0.06, gain: 0.12 }, i * 0.025); } break;
      case "creak": T({ f: 130, f2: 210, dur: 0.55, gain: 0.22, type: "sawtooth", at: 0.08, vib: 14 }); B({ f: 700, q: 6, dur: 0.5, gain: 0.12 }); break;
      case "door": T({ f: 70, f2: 45, dur: 0.18, gain: 0.7 }); B({ f: 350, q: 1, dur: 0.12, gain: 0.5 }); break;
      case "door_creak": T({ f: 110, f2: 260, dur: 0.9, gain: 0.25, type: "sawtooth", at: 0.1, vib: 18 }); B({ f: 800, q: 7, dur: 0.8, gain: 0.14 }); T({ f: 65, dur: 0.18, gain: 0.7 }, 0.85); break;
      case "drop": T({ f: 90, f2: 50, dur: 0.2, gain: 0.7 }); T({ f: 900, dur: 0.1, gain: 0.15, type: "square" }, 0.03); B({ f: 2000, q: 2, dur: 0.1, gain: 0.3 }, 0.02); break;
      case "pickup": T({ f: 700, f2: 1100, dur: 0.12, gain: 0.18 }); break;
      case "chain": for (let i = 0; i < 5; i++) { B({ f: 2600, q: 4, dur: 0.07, gain: 0.5 }, i * 0.11); T({ f: 1700 + i * 130, dur: 0.07, gain: 0.12, type: "triangle" }, i * 0.11); } B({ f: 1400, q: 1, dur: 0.15, gain: 0.8 }, 0.6); T({ f: 300, f2: 120, dur: 0.3, gain: 0.5 }, 0.62); break;
      case "unlock": T({ f: 1800, dur: 0.05, gain: 0.3, type: "square" }); T({ f: 120, f2: 70, dur: 0.25, gain: 0.7 }, 0.12); B({ f: 900, q: 6, dur: 0.7, gain: 0.15 }, 0.3); break;
      case "fuel": B({ f: 300, q: 2, dur: 2.2, gain: 0.35, at: 0.3 }); T({ f: 160, f2: 240, dur: 2, gain: 0.08, type: "triangle", vib: 30 }); break;
      case "engine": T({ f: 40, f2: 95, dur: 2.2, gain: 0.5, type: "sawtooth", at: 0.3, vib: 8 }); T({ f: 80, f2: 150, dur: 2.2, gain: 0.2, type: "square", at: 0.3 }); B({ f: 200, type: "lowpass", dur: 2.2, gain: 0.5, at: 0.2 }); break;
      case "alarm": for (let i = 0; i < 6; i++) T({ f: i % 2 ? 660 : 880, dur: 0.2, gain: 0.25, type: "square", at: 0.01 }, i * 0.22); break;
      case "trap_set": T({ f: 1500, dur: 0.04, gain: 0.25, type: "square" }); B({ f: 3000, q: 3, dur: 0.06, gain: 0.3 }, 0.07); break;
      case "trap_snap": T({ f: 1200, f2: 400, dur: 0.35, gain: 0.5, type: "triangle" }); B({ f: 3500, type: "highpass", dur: 0.12, gain: 0.7 }); T({ f: 80, dur: 0.2, gain: 0.8 }); break;
      case "disarm": for (let i = 0; i < 6; i++) T({ f: 1900 + (i % 2) * 300, dur: 0.03, gain: 0.2, type: "square" }, i * 0.18); break;
      case "freeze": T({ f: 2200, f2: 260, dur: 0.7, gain: 0.3 }); T({ f: 3100, f2: 900, dur: 0.6, gain: 0.12, type: "triangle" }, 0.05); B({ f: 6000, type: "highpass", dur: 0.4, gain: 0.25 }); break;
      case "flash": B({ f: 5000, type: "highpass", dur: 0.25, gain: 0.8, at: 0.002 }); T({ f: 3200, dur: 1.2, gain: 0.15 }, 0.02); break;
      case "chute": B({ f: 1200, q: 1.5, f2: 220, dur: 1.2, gain: 0.5, at: 0.1 }); T({ f: 60, f2: 40, dur: 0.35, gain: 0.9 }, 1.15); B({ f: 500, dur: 0.25, gain: 0.7 }, 1.15); break;
      case "crawl": for (let i = 0; i < 4; i++) B({ f: 700, type: "lowpass", dur: 0.25, gain: 0.25, at: 0.05 }, i * 0.3); break;
      case "bookshelf": T({ f: 60, f2: 85, dur: 1, gain: 0.35, type: "sawtooth", at: 0.2, vib: 10 }); B({ f: 400, type: "lowpass", dur: 1, gain: 0.35 }); break;
      case "hide": B({ f: 260, type: "lowpass", dur: 0.2, gain: 0.5 }); T({ f: 70, dur: 0.12, gain: 0.35 }); break;
      case "catch": T({ f: 70, f2: 35, dur: 0.5, gain: 1 }); B({ f: 900, q: 0.6, dur: 0.3, gain: 0.9 }); T({ f: 140, f2: 70, dur: 0.9, gain: 0.35, type: "sawtooth" }, 0.05); break;
      case "escape": for (let i = 0; i < 4; i++) T({ f: 523 * Math.pow(1.25, i), dur: 0.5, gain: 0.18, type: "triangle" }, i * 0.12); break;
      case "hit": B({ f: 700, q: 0.8, f2: 2500, dur: 0.18, gain: 0.35 }); break;
      case "ping": T({ f: 880, f2: 1320, dur: 0.18, gain: 0.15 }); break;
    }
  }

  /** 3B konumlu ses. occl: kaynakla dinleyici arasındaki duvar sayısı. */
  playAt(kind: SoundKind, x: number, y: number, z: number, loud: number, occl = 0) {
    const c = this.ctx; if (!c || this.active > 36) return;
    const p = c.createPanner();
    p.panningModel = "HRTF"; p.distanceModel = "inverse"; p.refDistance = 1.6; p.maxDistance = 80; p.rolloffFactor = 1.5;
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
    const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = Math.max(500, 16000 / (1 + occl * 2.6)); lp.Q.value = 0.4;
    const g = c.createGain(); g.gain.value = (0.45 + loud * 0.9) * Math.pow(0.62, occl);
    p.connect(lp); lp.connect(g); g.connect(this.sfxG);
    this.active++; setTimeout(() => { this.active--; }, 2500);
    this.trigger(kind, p);
  }
  playLocal(kind: SoundKind, gain = 0.6) {
    const c = this.ctx; if (!c) return;
    const g = c.createGain(); g.gain.value = gain; g.connect(this.sfxG);
    this.trigger(kind, g);
  }
  private trigger(kind: SoundKind, dest: AudioNode) {
    const buf = this.overrides[kind];
    if (buf && this.ctx) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.connect(dest); s.start(); return; }
    this.synth(kind, dest);
  }
  /** Körlük sırasında: bilinen çıkışa yönlendiren yumuşak yön ipucu (oyuncu konumu açığa çıkarmaz). */
  landmark(x: number, y: number, z: number) {
    const c = this.ctx; if (!c) return;
    const p = c.createPanner(); p.panningModel = "HRTF"; p.refDistance = 4; p.rolloffFactor = 0.6; p.maxDistance = 120; p.distanceModel = "inverse";
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
    const g = c.createGain(); g.gain.value = 0.5; p.connect(g); g.connect(this.sfxG);
    const t = c.currentTime + 0.01;
    this.tone(p, t, { f: 660, dur: 0.5, gain: 0.22, type: "sine" }); this.tone(p, t + 0.22, { f: 990, dur: 0.6, gain: 0.18, type: "sine" });
  }

  private startAmbience() {
    const c = this.ctx!; if (this.started) return; this.started = true;
    // Yağmur
    const rain = c.createBufferSource(); rain.buffer = this.noise; rain.loop = true;
    const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 2400; bp.Q.value = 0.35;
    const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 700;
    const rg = c.createGain(); rg.gain.value = 0.3;
    rain.connect(bp); bp.connect(hp); hp.connect(rg); rg.connect(this.ambG); rain.start();
    // Rüzgar
    const wind = c.createBufferSource(); wind.buffer = this.noise; wind.loop = true;
    const wl = c.createBiquadFilter(); wl.type = "lowpass"; wl.frequency.value = 260; wl.Q.value = 3;
    const wg = c.createGain(); wg.gain.value = 0.3;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.08; const lg = c.createGain(); lg.gain.value = 160; lfo.connect(lg); lg.connect(wl.frequency); lfo.start();
    wind.connect(wl); wl.connect(wg); wg.connect(this.ambG); wind.start();
    // Müzik: karanlık drone
    for (const [f, det] of [[55, 0], [55.4, 3], [82.4, -4], [110.6, 6]] as const) {
      const o = c.createOscillator(); o.type = "sawtooth"; o.frequency.value = f; o.detune.value = det;
      const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 220; lp.Q.value = 2;
      const og = c.createGain(); og.gain.value = 0.05;
      const l2 = c.createOscillator(); l2.frequency.value = 0.05 + Math.random() * 0.05; const l2g = c.createGain(); l2g.gain.value = 90; l2.connect(l2g); l2g.connect(lp.frequency); l2.start();
      o.connect(lp); lp.connect(og); og.connect(this.musicG); o.start();
    }
    const thunder = () => {
      if (!this.ctx) return;
      const t = this.ctx.currentTime + 0.05;
      const g = this.ctx.createGain(); g.connect(this.ambG);
      this.burst(g, t, { f: 180, type: "lowpass", dur: 4.5, gain: 0.9, at: 0.4 });
      this.burst(g, t + 0.6, { f: 120, type: "lowpass", dur: 3, gain: 0.5, at: 0.2 });
      this.thunderTimer = setTimeout(thunder, 25000 + Math.random() * 40000);
    };
    this.thunderTimer = setTimeout(thunder, 12000 + Math.random() * 15000);
  }
  dispose() {
    if (this.thunderTimer) clearTimeout(this.thunderTimer);
    void this.ctx?.close();
    this.ctx = null; this.started = false;
  }
}
