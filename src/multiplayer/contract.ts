import type { MiniGameId } from '../minigames/schema';
import type { MiniGameContext, Session } from '../minigames/types';
import type {
  GroupSize,
  Match,
  Member,
  Offer,
  Peer,
  PeerLook,
  PhraseId,
  Sample,
  Sides,
  TurnPick,
} from './protocol';
import type { TurnSign } from './games/order';
import type { Plan } from './server/teams';

// What the parts of multiplayer know of each other. Without a room nothing of
// this runs: see docs/MULTIPLAYER.md.

/** 'off' alone; 'lost' while the connection is being made again. */
export type RoomStatus = 'off' | 'joining' | 'in' | 'lost';

export interface RoomState {
  status: RoomStatus;
  code?: string | undefined;
  size?: GroupSize | undefined;
  you?: string | undefined;
  leader?: string | undefined;
  /** The others, not you. */
  peers: readonly Peer[];
  offer?: Offer | undefined;
  match?: Match | undefined;
  /** Why the last try failed or the room ended, in words for the player. */
  problem?: string | undefined;
  /** For the leader: the last game that a friend asked for. */
  wished?: { id: string; game: string } | undefined;
  /** Last ready phrase of each player ('you' too), and when (performance.now()). */
  said: Readonly<Record<string, { phrase: PhraseId; at: number } | undefined>>;

  create: (size: GroupSize, name: string) => void;
  join: (code: string, name: string) => void;
  leave: () => void;
  say: (phrase: PhraseId) => void;
  /** Leader only. */
  remove: (id: string) => void;
  lead: (id: string) => void;
  offerGame: (game: string, mode: string, sides: Sides, most: number) => void;
  /** Leader only: who plays with whom. */
  arrange: (plan: Plan) => void;
  /** Captain only: who plays next. */
  pick: (pick: TurnPick) => void;
  /** Not the leader: asks the leader for this game. */
  wish: (game: string) => void;
  begin: () => void;
  answer: (yes: boolean) => void;
  /** Out of the game, still in the room. */
  quitMatch: () => void;
  /** Host or leader: over for everybody. */
  endMatch: () => void;
}

/** What comes too often for React; every `on` gives back how to stop. */
export interface RoomWire {
  sendMoves: (samples: Sample[]) => void;
  /** A game event for the others in the match; false when it could not be sent. */
  sendPlay: (event: unknown) => boolean;
  sendVoice: (sound: Uint8Array) => void;
  onMoves: (fn: (id: string, samples: Sample[]) => void) => () => void;
  onPlay: (fn: (from: string, event: unknown) => void) => () => void;
  /** `from` is the player id. */
  onVoice: (fn: (from: string, sound: Uint8Array) => void) => () => void;
}

/** A shared game: the host component runs its session like any mini-game. */
export interface SharedContext extends MiniGameContext {
  match: Match;
  /** Your own id. */
  you: string;
  /** You decide what the rules leave open. */
  isHost: () => boolean;
  /** Friends in the match who are still there, you too. */
  present: () => ReadonlySet<string>;
  nameOf: (member: Member) => string;
  /** How a friend looks, also after he has left; undefined for the computer's players. */
  lookOf: (member: Member) => PeerLook | undefined;
  send: (event: unknown) => boolean;
  onEvent: (fn: (from: string, event: unknown) => void) => void;
}

/** A game with turns also says who plays now and who is next. */
export interface SharedSession extends Session {
  turnSign?(): TurnSign | undefined;
}

export interface SharedGame {
  id: MiniGameId;
  /** Where the title of the game for one does not fit. */
  title?: string;
  /** Modes of the game (src/minigames/registry.ts) that friends can play together. */
  modes: readonly string[];
  /** 'two' teams against each other, or everybody for the same score table. */
  sides: Sides;
  /** Places in a team; more friends play on a court of their own. */
  most?: number;
  start: (ctx: SharedContext) => SharedSession;
}
