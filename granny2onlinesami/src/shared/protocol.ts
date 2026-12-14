// Ağ sözleşmesi: istemci <-> sunucu mesaj tipleri.
export type Role = "survivor" | "hunter";
export type Mode = "classic" | "double";
export type HunterSelect = "random" | "volunteer" | "host";
export type ObjectiveItem = "frontKey" | "boltCutters" | "carKey" | "fuelCan";
export type BonusItem = "freeze" | "flash";
export type ItemType = ObjectiveItem | BonusItem;
export type PingKind = "item" | "help" | "exit" | "danger";
export type FloorId = "B" | "G" | "U" | "A" | "garden";

export interface RoomSettings {
  mode: Mode;
  hunterSelect: HunterSelect;
  lives: number;
}

export interface LobbyPlayer {
  id: string;
  name: string;
  ready: boolean;
  volunteer: boolean;
  connected: boolean;
  isHost: boolean;
  isDummy: boolean;
  role?: Role; // sadece maç başladıktan sonra
}

export interface LobbyState {
  code: string;
  isPrivate: boolean;
  phase: "lobby" | "countdown" | "playing" | "ended";
  countdown: number;
  settings: RoomSettings;
  players: LobbyPlayer[];
  hostPick: string[];
  youId: string;
}

// --- İstemci -> Sunucu ---
export interface Cmd {
  seq: number;
  mx: number; // sağ(+)/sol(-)
  mz: number; // ileri(+)/geri(-)
  yaw: number;
  pitch: number;
  sneak: boolean;
}

export type ClientMsg =
  | { t: "create"; name: string; isPrivate?: boolean }
  | { t: "join"; code: string; name: string }
  | { t: "quick"; name: string }
  | { t: "leave" }
  | { t: "ready"; ready: boolean }
  | { t: "volunteer"; volunteer: boolean }
  | { t: "settings"; settings: Partial<RoomSettings> }
  | { t: "pick"; ids: string[] }
  | { t: "dummy" }
  | { t: "rematch" }
  | { t: "cmds"; cmds: Cmd[] }
  | { t: "interact" }
  | { t: "attack" }
  | { t: "bonus" }
  | { t: "trap" }
  | { t: "drop" }
  | { t: "ping"; kind: PingKind }
  | { t: "spectate" }
  | { t: "cancel" };

// --- Sunucu -> İstemci ---
export interface DoorState { id: string; open: boolean; locked: boolean }
export interface ItemState { id: string; type: ItemType; x: number; y: number; z: number }
export interface TrapState { id: string; x: number; y: number; z: number; left: number }

export type AnimState =
  | "idle" | "walk" | "sneak" | "catch" | "hit" | "frozen" | "blind" | "interact"
  | "pickup" | "use" | "trap" | "hide" | "unhide" | "respawn" | "escape" | "down";

export interface PlayerView {
  id: string;
  name: string;
  role: Role;
  x: number; y: number; z: number; yaw: number;
  anim: AnimState;
  speed: number;
  protect: boolean;
  slowed: boolean;
  idx: number;
}

export interface YouState {
  id: string;
  role: Role;
  state: "alive" | "respawning" | "eliminated" | "escaped";
  x: number; y: number; z: number; vy: number;
  ack: number;
  lives: number;
  inv: ObjectiveItem[];
  bonus: BonusItem | null;
  hidden: boolean;
  traveling: boolean;
  canMove: boolean;
  speedMul: number;
  respawnLeft: number;
  protect: boolean;
  frozen: number;
  blind: number;
  immune: number;
  slow: number;
  action: { kind: string; progress: number; label: string } | null;
  prompt: { id: string; label: string } | null;
  trapCooldown: number;
  trapsActive: number;
  spectating: string | null;
}

export interface ExitState {
  chained: boolean;
  locked: boolean;
  frontOpen: boolean;
  fueled: boolean;
  carStarted: boolean;
  carPassengers: number;
  carGone: boolean;
}

export interface Snapshot {
  t: "snap";
  time: number; // kalan süre
  headStart: number; // kalan baş başlangıç süresi
  phase: "playing" | "ended";
  you: YouState;
  players: PlayerView[];
  doors: DoorState[];
  items: ItemState[];
  traps: TrapState[];
  exits: ExitState;
  hideOcc: string[]; // dolu saklanma noktası kimlikleri (sadece takım arkadaşlarına açık)
  escaped: number;
  need: number;
  survivorsLeft: number;
  objectives: { frontKey: boolean; boltCutters: boolean; carKey: boolean; fuelCan: boolean };
}

export interface SoundEvent {
  t: "sound";
  kind: SoundKind;
  x: number; y: number; z: number;
  loud: number;
  self?: boolean;
}

export type SoundKind =
  | "step_wood" | "step_tile" | "step_concrete" | "step_carpet" | "step_grass" | "step_gravel" | "step_soil" | "step_glass"
  | "creak" | "door" | "door_creak" | "drop" | "pickup" | "chain" | "unlock" | "engine" | "alarm" | "trap_set" | "trap_snap"
  | "disarm" | "freeze" | "flash" | "chute" | "crawl" | "bookshelf" | "hide" | "catch" | "escape" | "fuel" | "hit" | "ping";

export interface NoiseMarker {
  t: "noise";
  id: string;
  x: number; y: number; z: number;
  floor: FloorId;
  loud: number;
  ttl: number;
}

export interface PingEvent { t: "ping"; id: string; kind: PingKind; x: number; y: number; z: number; from: string; ttl: number }

export interface Results {
  t: "results";
  winner: Role | "none";
  reason: string;
  players: { id: string; name: string; role: Role; escaped: boolean; eliminated: boolean; lives: number; catches: number }[];
}

export type ServerMsg =
  | { t: "welcome"; token: string; id: string }
  | { t: "lobby"; lobby: LobbyState | null }
  | { t: "error"; message: string }
  | { t: "start"; role: Role; mode: Mode; teammates: string[]; seed: number }
  | { t: "toast"; message: string; tone?: "info" | "warn" | "good" | "bad" }
  | { t: "fx"; kind: "hit" | "frozen" | "blind" | "caught" | "trap" | "respawn" | "escaped" | "eliminated"; dur?: number }
  | Snapshot
  | SoundEvent
  | NoiseMarker
  | PingEvent
  | Results;
