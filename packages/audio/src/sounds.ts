/**
 * AFTERFALL sound: the sound table and the event -> sound mapping.
 *
 * Deliberately pure: no WebAudio, DOM or Three here, so it can be tested in
 * Node and reused by tools (headless-run, sweep) and by the interface. The
 * director (director.ts) is what actually plays.
 */

export type FxKind = "shot" | "melee" | "hit" | "death" | "noise" | "build" | "craft" | "collapse";

/** O que a simulacao publica em `sim.fx` (subconjunto estrutural de core). */
export interface FxEvent {
  seq: number;
  type: string;
  x: number;
  y: number;
}

/** O que a simulacao publica em `sim.state.alerts`. */
export interface AlertEvent {
  id: number;
  key: string;
}

export interface SoundSpec {
  /** Arquivo em `public/sfx`. */
  file: string;
  gain: number;
  /** Vozes simultaneas deste som. */
  maxVoices: number;
  /** Intervalo minimo entre dois disparos do mesmo som. */
  minGapMs: number;
  /** Variacao aleatoria de altura, em cents. */
  detune: number;
}

export const SOUNDS: Record<string, SoundSpec> = {
  shot: { file: "shot.wav", gain: 0.9, maxVoices: 6, minGapMs: 35, detune: 90 },
  melee: { file: "melee.wav", gain: 0.8, maxVoices: 5, minGapMs: 40, detune: 120 },
  hit: { file: "hit.wav", gain: 0.75, maxVoices: 6, minGapMs: 30, detune: 140 },
  death: { file: "death.wav", gain: 0.85, maxVoices: 4, minGapMs: 60, detune: 80 },
  noise: { file: "noise.wav", gain: 0.55, maxVoices: 3, minGapMs: 90, detune: 60 },
  build: { file: "build.wav", gain: 0.8, maxVoices: 4, minGapMs: 50, detune: 100 },
  horde: { file: "alert_horde.wav", gain: 0.95, maxVoices: 1, minGapMs: 4000, detune: 0 },
  dawn: { file: "alert_dawn.wav", gain: 0.7, maxVoices: 1, minGapMs: 2000, detune: 0 },
  defeat: { file: "death.wav", gain: 0.9, maxVoices: 1, minGapMs: 3000, detune: 0 },
  ui: { file: "ui_click.wav", gain: 0.5, maxVoices: 2, minGapMs: 40, detune: 0 },
  // The city's wildlife (synth.ts): made when the director starts, not loaded from a file.
  // Birdsong stays faint: the city is dead, and a cheerful morning chorus is the wrong mood.
  chirp: { file: "synth:chirp", gain: 0.12, maxVoices: 2, minGapMs: 400, detune: 300 },
  caw: { file: "synth:caw", gain: 0.32, maxVoices: 2, minGapMs: 800, detune: 120 },
  flutter: { file: "synth:flutter", gain: 0.45, maxVoices: 3, minGapMs: 250, detune: 200 },
  bark: { file: "synth:bark", gain: 0.55, maxVoices: 2, minGapMs: 350, detune: 150 },
  squeak: { file: "synth:squeak", gain: 0.22, maxVoices: 2, minGapMs: 400, detune: 250 },
  // The dead, heard before they are seen.
  moan: { file: "synth:moan", gain: 0.5, maxVoices: 4, minGapMs: 300, detune: 250 },
  groan: { file: "synth:groan", gain: 0.45, maxVoices: 3, minGapMs: 250, detune: 250 },
  shuffle: { file: "synth:shuffle", gain: 0.35, maxVoices: 3, minGapMs: 400, detune: 200 },
  // The night, and the city far off (ambient.ts decides when and where).
  owl: { file: "synth:owl", gain: 0.3, maxVoices: 1, minGapMs: 3000, detune: 80 },
  snap: { file: "synth:snap", gain: 0.35, maxVoices: 2, minGapMs: 800, detune: 200 },
  creak: { file: "synth:creak", gain: 0.3, maxVoices: 2, minGapMs: 1500, detune: 200 },
  clang: { file: "synth:clang", gain: 0.3, maxVoices: 2, minGapMs: 1500, detune: 150 },
  can: { file: "synth:can", gain: 0.25, maxVoices: 1, minGapMs: 2000, detune: 200 },
  fence: { file: "synth:fence", gain: 0.25, maxVoices: 1, minGapMs: 1500, detune: 150 },
  alarm: { file: "synth:alarm", gain: 0.2, maxVoices: 1, minGapMs: 20000, detune: 60 },
};

/**
 * Looping beds the soundscape mixes under everything, each at its own ceiling: crickets at
 * night, frogs near water at night, the wind, the rain (synth.ts).
 */
export const BEDS: Record<"crickets" | "frogs" | "wind" | "rain" | "horde", { gain: number }> = {
  crickets: { gain: 0.16 },
  frogs: { gain: 0.22 },
  wind: { gain: 0.28 },
  rain: { gain: 0.45 },
  // Many of the dead out of sight: a crowd of moans that swells as they come.
  horde: { gain: 0.45 },
};

export type SoundscapeLevels = Partial<Record<keyof typeof BEDS, number>>;

/** Whether a sound is made by the synthesizer rather than loaded. */
export function isSynth(file: string): boolean {
  return file.startsWith("synth:");
}

const FX_SOUND: Record<string, string> = {
  shot: "shot",
  melee: "melee",
  hit: "hit",
  death: "death",
  // A collapse is silent here: its alert (`alert.structureDestroyed`) already plays.
  // Noise only comes from gunfire, which already plays its shot: a second layer
  // on every shot would double the loudest sound in a fight.
  build: "build",
  // The existing tool sound still confirms workshop labour without construction dust.
  craft: "build",
};

const ALERT_SOUND: Record<string, string> = {
  "alert.hordeDetected": "horde",
  "alert.dawn": "dawn",
  "alert.victory": "dawn",
  "alert.defeat": "defeat",
  "alert.bitten": "hit",
  "alert.constructionComplete": "build",
  "alert.structureDestroyed": "build",
};

/** Som de um efeito da simulacao, ou null quando ele nao faz barulho. */
export function soundForFx(type: string): string | null {
  return FX_SOUND[type] ?? null;
}

/** Som de um alerta (chaves de `packages/core`), ou null quando e so texto. */
export function soundForAlert(key: string): string | null {
  return ALERT_SOUND[key] ?? null;
}

export interface Placed {
  gain: number;
  pan: number;
}

/** Camas de ambiencia, uma por metade do dia. Tocam em loop sob os efeitos. */
export const AMBIENCE: Record<string, { file: string; gain: number }> = {
  day: { file: "ambience_day.wav", gain: 0.35 },
  night: { file: "ambience_night.wav", gain: 0.45 },
};

/** Fase do relogio da simulacao -> cama de ambiencia. */
export function ambienceForPhase(phase: string): "day" | "night" | null {
  if (phase === "night" || phase === "dusk") return "night";
  if (phase === "day" || phase === "dawn") return "day";
  return null;
}

/**
 * Distance gain and stereo from the position relative to the screen centre.
 * `range` is the reach in world units: beyond it the sound fades out.
 */
export function spatial(dx: number, dy: number, range: number, yaw = 0): Placed {
  const dist = Math.hypot(dx, dy);
  const near = Math.max(0, 1 - dist / Math.max(1, range));
  return {
    gain: near * near,
    pan: Math.max(-1, Math.min(1, (dx * Math.cos(yaw) - dy * Math.sin(yaw)) / Math.max(1, range * 0.55))),
  };
}
