import type RAPIER from '@dimforge/rapier3d-compat';
import type { Camera, Group, WebGLRenderer } from 'three';
import type { GamesTable } from '../systems/fixtures';
import type { InputState } from '../systems/input-map';
import type { Pace } from '../systems/player-controller';
import type { Rapier, World } from '../systems/physics';
import type { Avatar } from '../systems/save';
import type { ClassroomHud } from './classroom/hud';
import type { Venue } from './venue';

// M11 mini-game contract (GAMEPLAY_SPEC §7). Each mini-game is an isolated
// module under src/minigames/<name>/: pure rules (unit tested) plus a session
// that the host starts, updates every frame and disposes on exit. Scores are
// session-only: nothing is saved (AGENTS.md rule 6).

export type Vec3 = [number, number, number];

/** What a session shows on the mini-game HUD. */
export interface MiniGameHud {
  /** Big line: "2 – 1", "34/1", "Score 6". */
  score: string;
  /** Small line: clock, ball count, question number. */
  status: string;
  /** Controls reminder. */
  help: string;
  /** The keys that do something now, drawn as keycaps (src/ui/KeysBar.tsx); without them `help` is taken apart. */
  keys?: readonly (readonly [key: string, does: string])[] | undefined;
  /** One short line at the top: what to do now (src/ui/StartCard.tsx). */
  goal?: string | undefined;
  /** Numbered choices (quiz, lab puzzle): 1–9 answer. */
  question?: {
    text: string;
    options: string[];
    /** A menu in the middle of the picture, with this title, for the mouse. */
    menu?: string;
    /** Low on the picture, so that the people behind it can be seen. */
    low?: boolean;
  };
  /** Everything that can be set before a match, on one screen. */
  setup?: SetupHud;
  /** The game draws score and keys itself: these words are for screen readers. */
  own?: boolean;
  /** Charge meter 0..1 while holding the mouse. */
  charge?: number;
  /** Table games: a panel beside the board instead of the sign above the play. */
  board?: BoardHud;
  /** Classroom games: meters, captions and cards over the whole picture. */
  classroom?: ClassroomHud;
  /** Stories: goal, conversation, notebook (src/stories/ui/StoryPanel.tsx). */
  story?: StoryHud;
  /** Games around the campus: a bigger screen of their own (src/ui/world). */
  world?: WorldHud;
  /** A match with two sides and a clock: big at the top of the picture. */
  match?: MatchHud;
}

/** Before a cricket match (src/ui/GroundMenu.tsx). `act` takes "row:choice" and "go". */
export interface SetupHud {
  title: string;
  lead: string;
  rows: { id: string; label: string; options: string[]; at: number }[];
  /** The button that begins. */
  go: string;
  foes: { title: string; names: (readonly [name: string, note: string])[] };
}

/** Score, clock and referee of a match (src/ui/MatchBoard.tsx). */
export interface MatchHud {
  you: number;
  them: number;
  /** Shirt colours of both sides. */
  colors: [string, string];
  clock: string;
  half: string;
  /** The last ten seconds, counted down. */
  last?: number | undefined;
  /** What the referee says, or what you have to do now; empty: nothing. */
  text: string;
  tone: 'us' | 'them' | 'plain';
  /** Exact state for tests. */
  state: string;
}

/** What a story shows on the screen. Every part is optional but the goal. */
export interface StoryHud {
  /** Small line over the goal: "Day 2 · Evening". */
  kicker: string;
  goal: string;
  /** Distance to the goal and its direction (radians clockwise from ahead). */
  way?: { metres: number; turn: number };
  /** What a key does now: ["E", "Talk to Zoya"]. */
  prompts: [key: string, does: string][];
  meters?: { label: string; value: number; word: string }[];
  /** Checklist or notes. */
  notes?: { title: string; lines: { text: string; done?: boolean }[] };
  /** Notebook with columns (rumours). */
  table?: { title: string; head: string[]; rows: string[][] };
  talk?: {
    /** New for every line, so its small entrance plays again. */
    id: number;
    speaker: string;
    about?: string;
    text: string;
    /** Empty: any of the continue keys goes on. */
    options: string[];
    /** A screen to look at, redrawn by the story. */
    picture?: HTMLCanvasElement;
    /** The answers are lines of a program. */
    mono?: boolean;
    /** Numbers (0 first) of answers that are crossed out. */
    struck?: number[];
  };
  toast?: { id: number; text: string };
  /** The whole screen between two scenes. */
  veil?: { title: string; text: string; open: boolean; flash?: boolean };
  /** Campus radio, on air (src/stories/radio/AirPanel.tsx). */
  air?: AirHud;
  /** Stories played by hand (src/stories/ui/LivePanel.tsx): this instead of the goal card. */
  live?: LiveHud;
}

/** The screen of the campus radio: the studio itself is the 3D scene. */
export interface AirHud {
  /** Who speaks now, and how much of it has been said (letters). */
  line?: { id: number; who: string; text: string; said: number; you?: boolean };
  /** What to say next; `left` 1..0 is the time for it. */
  answers?: { id: number; options: string[]; left: number; chosen: number };
  /** Telephone lines that wait. */
  calls?: { who: string; tag: string; tongue: string }[];
  /** 0..1 */
  meter: number;
  listeners: number;
  combo: number;
  /** A word about the last button. */
  flash?: { id: number; text: string; tone: 'good' | 'bad' | 'plain' };
  /** The button that is wanted now: its key and word, for those who look here. */
  cue?: { key: string; word: string; now: boolean };
  /** Exact state for tests. */
  state: string;
}

/** Signs of a story that is played by hand, not by reading. */
export interface LiveHud {
  /** The point one aims with: 0..1 is the ring of power, `on` somebody is in it. */
  aim?: { power?: number; on?: boolean };
  /** What lies under the point. */
  over?: string;
  /** Somebody speaks. */
  caption?: { id: number; who: string; text: string };
  /** Small counters at the left: ["Hits", "3 of 8"]. */
  chips?: [label: string, value: string][];
  meter?: { label: string; value: number; tone: 'good' | 'warn' | 'bad' };
  /** Distance and direction (radians, positive to the right). */
  way?: { metres: number; turn: number };
  keys?: [key: string, does: string][];
  /** One big word for a moment. */
  big?: { id: number; text: string; tone: 'good' | 'bad' | 'plain' };
  /** A small photo to compare with; `large` while the key is held. */
  photo?: { canvas: HTMLCanvasElement; label: string; large: boolean };
  /** Lies over the whole picture: powder and cream on one's own eyes. */
  glass?: HTMLCanvasElement;
  /** A chapter begins: its number and name slide past. */
  title?: { id: number; small: string; text: string };
}

/** What a game around the campus (src/minigames/world) shows besides score and status. */
export interface WorldHud {
  /** How to play, until the player starts. */
  brief?: {
    goal: string;
    steps: readonly string[];
    keys: readonly (readonly [key: string, what: string])[];
    /** Best result so far, in words. */
    best?: string;
  };
  meters?: {
    label: string;
    /** 0..1 */
    value: number;
    tone: 'good' | 'warn' | 'bad' | 'plain';
    note?: string;
  }[];
  /** Small marks in a row: dry pages, checkpoints, breakers. */
  marks?: { label: string; state: 'on' | 'off' | 'now' | 'next' }[];
  /** Points to the goal: radians from where one looks, positive to the right. */
  arrow?: { angle: number; text: string };
  /** One line in the middle for a moment. */
  flash?: { text: string; tone: 'good' | 'bad' | 'plain'; key: number };
  /** Own best, in words: "Best: 230 points". */
  best?: string | undefined;
  /** The end is near (time, last chance): this line of the score card warns. */
  urgent?: 'score' | 'status' | undefined;
  /** The game happens in the sky: messages stand low, out of its way. */
  low?: boolean;
  /** Somebody speaks, or a sound in words. */
  captions?: { key: number; who?: string; text: string; angle?: number }[];
  /** 0..1: rain on the glass at the edges of the screen. */
  wet?: number;
  /** Picture hunt: the picture to match and the frame of the camera. */
  photo?: {
    src: string;
    title: string;
    /** The camera is up: show its frame. */
    frame: boolean;
    zoom: string;
    /** Rises with every picture taken: the shutter closes for a moment. */
    shutter: number;
  };
  /** A panel to work on with the number keys (breaker boxes). */
  panel?: {
    title: string;
    text: string;
    options: { label: string; state?: 'on' | 'off' | 'bad' | 'lit' }[];
    /** A needle over a scale, with the part to stop in. */
    needle?: { at: number; from: number; to: number };
    foot: string;
  };
  /** Exact state for tests. */
  state: string;
}

/** What a table game (chess, carrom) shows beside the board. */
export interface BoardHud {
  players: {
    name: string;
    /** Short detail: "thinking…", "5 coins left". */
    note: string;
    /** Colour of their pieces, '#rrggbb'. */
    color: string;
    /** It is their turn. */
    active: boolean;
  }[];
  /** Moves so far, one line per pair (chess). */
  moves?: string[];
  /** The lines are sentences: one below the other. */
  wide?: boolean;
  /** Buttons; the session's `act` gets the id. */
  actions: {
    id: string;
    label: string;
    /** Key that does the same. */
    key: string;
    disabled?: boolean;
    /** Switched on (view, speed). */
    on?: boolean;
  }[];
  /** Read out by screen readers when it changes. */
  say: string;
  /** Exact state for tests (chess: FEN and phase). */
  state: string;
}

export interface MiniGameResult {
  /** One-line result: "You won 3–2", "Out for 23 (11 balls)". */
  summary: string;
  /** For tests and the result card. */
  score: Record<string, number>;
  /** More lines for the result card, which then also offers another round. */
  details?: string[];
}

export interface PlayerHandle {
  feet(): Vec3;
  teleport(feet: Vec3): void;
  /** Camera/body yaw (three.js, 0 faces -Z). */
  yaw(): number;
  /** Look pitch (radians, up is positive). */
  pitch(): number;
  setYaw(yaw: number): void;
  /** Request a one-shot body animation (kick, swing). */
  action(action: 'kick' | 'swing'): void;
  readonly collider: RAPIER.Collider;
}

export interface MiniGameContext {
  R: Rapier;
  world: World;
  /** Parent for everything the session draws; emptied on exit. */
  scene: Group;
  camera: Camera;
  input: InputState;
  player: PlayerHandle;
  venue: Venue;
  /** Seeded random numbers (tests are deterministic). */
  random: () => number;
  /** Add a DOM listener that is removed (and counted) on exit. */
  listen<K extends keyof (WindowEventMap & DocumentEventMap)>(
    target: Window | Document | HTMLElement,
    type: K,
    fn: (event: (WindowEventMap & DocumentEventMap)[K]) => void,
    options?: AddEventListenerOptions,
  ): void;
  /** Mini-game options (e.g. a quiz's questions) from data/minigames.json. */
  data: unknown;
  /** The fixture the player is facing (shelves for the book hunt). */
  focus():
    { kind: string; code?: string | undefined; label: string } | undefined;
  /** Shelf codes in the venue (book hunt). */
  shelves: string[];
  /** Games tables standing in the venue (chess, carrom). */
  tables?: GamesTable[];
  /** Where E starts this game (table, counter, bike yard), if it has such a place. */
  spot?: { position: Vec3; yaw: number };
  /** Draws the scene; table games use it for close-up shadows. */
  renderer?: WebGLRenderer;
  /** Friends play along: who is "you" on this screen, and who the others are. */
  look?: Avatar | undefined;
  cast?: ((athleteId: string) => Avatar | undefined) | undefined;
  /**
   * Friends play the same game side by side: random numbers for one thing,
   * the same for all, whatever each of them has done before.
   */
  luck?: ((what: string) => () => number) | undefined;
  /** The place from which the ways of all these friends are measured. */
  from?: Vec3 | undefined;
  /** How many friends play this together, and which of them you are (from 0). */
  friends?: { count: number; index: number } | undefined;
}

export interface Session {
  /** Advance by dt real seconds (paused overlays stop updates). */
  update(dt: number): void;
  hud(): MiniGameHud;
  /** Set once the game has finished on its own. */
  result(): MiniGameResult | undefined;
  /** A button of the board panel was pressed (`BoardHud.actions`). */
  act?(id: string): void;
  /**
   * Esc was pressed. True: the game took it (it shows its own pause menu);
   * without this the game ends at once.
   */
  escape?(): boolean;
  /** The player chose to leave in the game's own menu. */
  readonly quit?: boolean | undefined;
  /** Every frame while the start card or the Esc menu is open: camera only, no clock. */
  whileCard?(dt: number): void;
  /** With friends: what you have done so far that helps or troubles them; it only grows. */
  forFriends?(): readonly number[];
  /** A friend did this. False: not now, ask again. */
  fromFriend?(fact: number, name: string): boolean;
  /** Remove everything the session created (bodies, colliders, objects). */
  dispose(): void;
  /** The player moves freely (futsal, book hunt) or is placed (batting…). */
  readonly freeMovement: boolean;
  /** The session drives the camera this frame. */
  readonly ownsCamera: boolean;
  /**
   * How fast the player runs in this game (m/s): without a key and with Shift.
   * Left out: the walking and running speed of the campus.
   */
  readonly pace?: Pace | undefined;
}

/** What the start card says. With a card, Esc opens Go on / Start again / Leave. */
export interface GameCard {
  /** One plain sentence: what you do and when you have won. */
  goal: string;
  keys: readonly (readonly [key: string, does: string])[];
  /** A picture of the game: '/games/cards/<id>.webp', 16:9, under 40 kB. */
  picture?: string;
}

export interface MiniGameDef {
  id: string;
  title: string;
  modes: { id: string; label: string }[];
  card?: GameCard | ((mode: string) => GameCard);
  start(ctx: MiniGameContext, mode: string): Session;
}
