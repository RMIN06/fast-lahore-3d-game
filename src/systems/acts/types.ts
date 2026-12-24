import type { ActName } from '../../realism/acts/types';
import type { Activity, Seat, Vec3 } from '../npc';
import type { NpcState } from '../npc-sim';

/** Where somebody is. */
export interface Place {
  /** Room id (F-G-CAFE) or area id (lawns-central); undefined on the open ground. */
  id?: string;
  /** Kind of the room or area as in data/campus.json; 'outdoors' elsewhere. */
  kind: string;
  /** In a room of a block. */
  indoors: boolean;
}

/** Somebody close by, on the same floor. */
export interface Neighbour {
  id: string;
  npc: NpcState;
  body: 'male' | 'female';
  /** Metres between the two. */
  distance: number;
  /** The way to them: turn by this yaw and you face them. */
  bearing: number;
  /** The way they look now (yaw). */
  heading: number;
  /** Standing or sitting still, and not praying. */
  free: boolean;
  seated: boolean;
  /** Id of the one who is nearest to them: yourself, if you two are a pair. */
  nearest?: string;
  /** What they were asked to do last. */
  act?: ActName;
}

/** All that a picker knows. Asked four times a second, for people who are drawn and stand or sit still. */
export interface ActContext {
  npc: NpcState;
  id: string;
  body: 'male' | 'female';
  /** What the day's plan says: class, lunch, library, work … */
  doing?: Activity['kind'];
  seated: boolean;
  /** The real chair (or post behind a counter); without it people sit on a stool of their own. */
  chair?: Seat;
  /** The cafe table before this chair: its middle and turn. */
  table?: Seat;
  /** Waiting in the line of this counter. */
  queue?: 'cafe' | 'library';
  place: Place;
  /** Seconds, the same for everybody, never set back: use it to choose moments. */
  clock: number;
  /** The hour in the game (minutes after midnight), and its day (0 to 6). */
  minutes: number;
  day: number;
  /** Real seconds in a game minute: 1 on a fast day, 60 on Lahore time (and without it). */
  minuteSeconds?: number;
  /** 0..1, fixed per person, so that nobody acts in step. */
  habit: number;
  /** Metres to the player, and the way to them (yaw). */
  playerDistance: number;
  playerBearing: number;
  /** Seconds since the player talked to this person; Infinity if never. */
  sinceTalk: number;
  /** Everybody within NEIGHBOURS metres, nearest first. */
  neighbours: readonly Neighbour[];
  /** The last answer for this person, whoever gave it, and since when it holds (clock). */
  last?: ActWish;
  since: number;
  /** The act of the last answer played to its end. */
  ended: boolean;
}

/** What somebody should do now. Give the same answer for as long as it should go on. */
export interface ActWish {
  /** Without an act they talk, look at the phone or idle, but turn as wished. */
  act?: ActName;
  /** No talking with the hands and no phone while there is no act: they listen. */
  quiet?: boolean;
  /**
   * When it began or will begin, on the clock of the context. Two people who move
   * together need the same number; a new number plays a one-shot again.
   */
  start?: number;
  /** Id of the one it is done with, for acts whose hands touch somebody (`ActSpec.meet`). */
  with?: string;
  /** Turn the body this way while standing, for example to `neighbour.bearing`. */
  yaw?: number;
  /** Look at this point; null leaves the head to the clip. Without it: a glance at the player. */
  eyes?: Vec3 | null;
  /** Height of the table they sit at (m), for acts with `reach`. */
  table?: number;
}

export type Picker = (context: ActContext) => ActWish | undefined;
