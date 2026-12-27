import { Vector3 } from 'three';
import type { Group } from 'three';
import extras from '../../../data/details/extras.json';
import type { Look } from '../../world/character-mesh';
import { Athlete } from '../sports/athlete';
import type { Stance } from '../sports/athlete';
import { Players } from '../sports/players';

// Two people at the table with their right hands together. Everything is in the
// table's frame: metres, y up from the paving, z towards the player.

export const TABLE = extras.armwrestling;
const TOP = TABLE.table.h;
/** Elbows stand on the pads, the hands swing in an arc over them. */
const PIVOT = TOP + 0.045,
  ARM = 0.255;
/** Everybody sits a little to the left, so that the right shoulder is behind the pad. */
const ASIDE = 0.185;
const BACK = TABLE.bench.out;
/** Furthest turn of the hands while the round goes on, and when one is on the table (rad). */
const ALMOST = 1.18,
  DOWN = 1.44;

const v = new Vector3();

/** Middle of the two hands for a lean of −1 … 1. */
export function handsAt(turn: number, out: Vector3): Vector3 {
  return out.set(-Math.sin(turn) * ARM, PIVOT + Math.cos(turn) * ARM, 0);
}
export const turnOf = (lean: number) =>
  Math.abs(lean) >= 1 ? Math.sign(lean) * DOWN : lean * ALMOST;

const row = (...n: number[]) => [[0, ...n]];
function sitting() {
  const tracks = {
    hip: row(0, -0.385, 0.02),
    turn: row(0.2, 0, 0),
    spine: row(0.3, 0, 0),
    footL: row(-0.17, 0, -0.3),
    footR: row(0.17, 0, -0.3),
    step: row(1, 1),
    toe: row(0, 0),
    reach: row(1, 1),
    handL: row(-0.27, TOP + 0.045, -0.4),
    handR: row(0.17, 1.05, -0.6),
    elbowL: row(-0.9, -0.5, 0.3),
    elbowR: row(0.12, -1, 0.1),
    dir: row(0, 0.96, 0.53),
    face: row(-1, 0, 0),
    curl: row(0.35, 0.8),
  };
  return tracks;
}

export interface Fighter {
  id: string;
  body: 'male' | 'female';
  shirt: string;
  avatar?: Omit<Look, 'outfitColor'>;
}

export class Wrestler {
  readonly athlete: Athlete;
  private readonly tracks = sitting();
  /** 1 the player's side, −1 across from it. */
  constructor(
    players: Players,
    who: Fighter,
    private readonly side: 1 | -1,
    root: Group,
  ) {
    const stance: Stance = {
      width: 0.17,
      stagger: 0,
      hold: true,
      tracks: this.tracks,
    };
    this.athlete = new Athlete(
      players.figure({
        id: who.id,
        body: who.body,
        shirt: who.shirt,
        avatar: who.avatar,
      }),
      stance,
    );
    this.athlete.place(-side * ASIDE, 0, side * BACK, side > 0 ? 0 : Math.PI);
    root.add(this.athlete.root);
  }

  /**
   * @param turn How far the hands are over to the player's left (rad).
   * @param effort 0 … 1, how hard this one works.
   */
  update(dt: number, turn: number, effort: number, look: Vector3) {
    const { tracks: t, side, athlete } = this;
    const k = athlete.solver.scale;
    const own = turn * side,
      c = Math.cos(own),
      s = Math.sin(own);
    handsAt(turn, v);
    // Both palms meet in the middle: each hand stays on its own side of it.
    v.x += side * 0.012;
    athlete.local(v, v).divideScalar(k);
    t.handR[0]!.splice(1, 3, v.x, v.y, v.z);
    // The grip leans over with the arms: a turn about the line between the two.
    t.dir[0]!.splice(1, 3, -0.96 * s, 0.96 * c, 0.53);
    t.face[0]!.splice(1, 3, -c, -s, 0);
    t.spine[0]!.splice(1, 3, 0.3 + 0.1 * effort, 0.1 * s, 0.2 * s);
    t.handL[0]![2] = (TOP + 0.045) / k;
    athlete.look.copy(look);
    athlete.update(dt);
  }
}
