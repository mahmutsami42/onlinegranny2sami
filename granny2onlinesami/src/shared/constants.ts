// Oyun sabitleri — sunucu ve istemci aynı değerleri kullanır.
export const TICK_RATE = 30;
export const TICK_DT = 1 / TICK_RATE;
export const SNAPSHOT_EVERY = 2; // 15 Hz anlık görüntü

export const ROOM_SIZE = 4;
export const MATCH_SECONDS = 480;
export const HEAD_START_SECONDS = 15;
export const RESPAWN_SECONDS = 15;
export const RESPAWN_PROTECT_SECONDS = 2;
export const DEFAULT_LIVES = 3;
export const MIN_LIVES = 1;
export const MAX_LIVES = 5;
export const LOBBY_COUNTDOWN_SECONDS = 5;
export const RECONNECT_GRACE_SECONDS = 45;
export const RESULTS_SECONDS = 60;

export const SURVIVOR_SPEED = 3.9;
export const HUNTER_SPEED = 4.2;
export const SNEAK_FACTOR = 0.5;
export const TRAP_SLOW_FACTOR = 0.5;

export const PLAYER_RADIUS = 0.32;
export const PLAYER_HEIGHT = 1.6;
export const EYE_HEIGHT = 1.5;
export const STEP_UP = 0.55;
export const GRAVITY = 20;

export const CATCH_RANGE = 1.9;
export const ATTACK_COOLDOWN = 1.3;

export const TRAP_COOLDOWN = 20;
export const TRAP_MAX_ACTIVE = 3;
export const TRAP_LIFETIME = 60;
export const TRAP_SLOW_SECONDS = 5;
export const TRAP_DISARM_SECONDS = 3;
export const TRAP_TRIGGER_RADIUS = 0.75;
export const TRAP_EXCLUSION = 2.5;

export const FREEZE_SECONDS = 2;
export const BLIND_SECONDS = 5;
export const CONTROL_IMMUNITY_SECONDS = 8;
export const BONUS_RANGE = 14;

export const NOISE_MIN_TTL = 2;
export const NOISE_MAX_TTL = 3;
export const FOOTSTEP_MARK_INTERVAL = 1.1;
export const VISION_RANGE = 26;

export const CHAIN_CUT_SECONDS = 3;
export const UNLOCK_SECONDS = 2.5;
export const REFUEL_SECONDS = 3;
export const CAR_START_SECONDS = 2.5;
export const PASSAGE_TRAVEL_SECONDS = 2.2;
export const HIDE_ENTER_SECONDS = 0.8;
export const HIDE_EXIT_SECONDS = 0.7;
export const CAR_CAPACITY = 2;
export const CAR_ESCAPE_SECONDS = 4;

export const PING_LIFETIME = 6;
export const HEARTBEAT_SECONDS = 15;
