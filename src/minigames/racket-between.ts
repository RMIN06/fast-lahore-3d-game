import { Vector3 } from 'three';
import type { Athlete, Motion } from './sports/athlete';
import { HAND_ON_HEART } from './sports/motion-cricket';
import { TAKE_IT, TOSS_OVER } from './sports/racket-reactions';
import type { Move } from './sports/racket-motion';
import { solveLaunch } from './sports/flight';
import type { Launch, RallyGame, Side } from './rally-game';

// What two players do when the shuttle is not in play: they walk to the net and
// shake hands, before and after the match, and somebody fetches the shuttle and
// gives it to the one who serves. A click skips all of it.

const PACE = 2.1;
const spot = new Vector3(),
  to = new Vector3(),
  hand = new Vector3();
const signOf = (s: Side) => (s ? 1 : -1);

/** Walks looking ahead; close to the goal it turns to `yaw`. True when there. */
export function walkTo(
  who: Athlete,
  dt: number,
  x: number,
  z: number,
  yaw: number,
  pace = PACE,
) {
  const left = who.go(dt, x, z, pace, 7);
  const v = Math.hypot(who.vx, who.vz);
  const ahead = left > 0.7 && v > 0.4;
  who.face(dt, ahead ? Math.atan2(-who.vx, -who.vz) : yaw, 5);
  // There, and turned the right way.
  return left < 0.12 && Math.cos(who.yaw - yaw) > 0.985;
}

export interface MeetingPlace {
  /** Metres from the net and across, where each of them stands. */
  a: number;
  b: number;
  /** Where they come from. */
  from: number;
  shake: Motion;
}

export class Greeting {
  over = false;
  /** The hands are together. */
  met = false;
  private t = 0;

  constructor(
    private readonly game: RallyGame,
    private readonly place: MeetingPlace,
  ) {}

  /** Before the match they come from outside, after it from where they are. */
  begin(arrive: boolean) {
    const { stage, players, sport } = this.game;
    const { from, b } = this.place;
    this.t = 0;
    this.over = this.met = false;
    for (const s of [0, 1] as const) {
      const who = players[s];
      this.game.carry(s, 'left');
      who.stand(sport.stances.free);
      if (!arrive) continue;
      const g = signOf(s);
      stage.p(g * from, b, 0, spot);
      who.place(spot.x, stage.court.y, spot.z, this.game.facing(s));
    }
  }

  update(dt: number) {
    const { stage, players } = this.game;
    const { a, b, shake } = this.place;
    let there = true;
    this.t += dt;
    for (const s of [0, 1] as const) {
      const who = players[s];
      stage.p(signOf(s) * a, b, 0, to);
      // Round the end of a table, not through it.
      this.game.sport.round?.(this.game, who, to);
      if (!walkTo(who, dt, to.x, to.z, this.game.facing(s))) there = false;
      const other = players[s ? 0 : 1];
      who.look.copy(other.at).setY(stage.court.y + 1.6);
    }
    if (!this.met) {
      if (!there && this.t < 9) return;
      this.met = true;
      this.t = 0;
      const men = stage.avatar.body === 'male';
      for (const p of players) p.play(men ? shake : HAND_ON_HEART);
      return;
    }
    if (this.t > shake.seconds - 0.1) this.over = true;
  }
}

type Step = 'go' | 'take' | 'turn' | 'pass' | 'done';

/** Somebody bends for the shuttle and it goes to the one who serves. */
export class Fetching {
  step: Step = 'done';
  private side: Side = 0;
  private t = 0;
  private fly = 0;
  private readonly launch: Launch = { v: [0, 0, 0], spin: [0, 0, 0] };

  constructor(private readonly game: RallyGame) {}

  /** True when somebody can get it. */
  begin(): boolean {
    const { stage, flight: f, sport } = this.game;
    const a = stage.a(f.x, f.z),
      b = stage.b(f.x, f.z);
    this.side = a < 0 ? 0 : 1;
    this.t = 0;
    const ok = f.y < stage.court.y + 0.3 && sport.canFetch(Math.abs(a), b);
    this.step = ok ? 'go' : 'done';
    return ok;
  }

  update(dt: number) {
    const { game } = this;
    const { stage, flight: f, players, sport } = game;
    const who = players[this.side];
    this.t += dt;
    if (this.step === 'go') {
      // The left hand comes down in front of the feet, a little to the left.
      const dx = f.x - who.at.x,
        dz = f.z - who.at.z;
      const d = Math.hypot(dx, dz) || 1;
      const yaw = Math.atan2(-dx, -dz);
      stage.p(stage.a(f.x, f.z), stage.b(f.x, f.z), 0, to);
      const near = sport.take.near;
      to.x -= (dx / d) * near;
      to.z -= (dz / d) * near;
      sport.round?.(game, who, to);
      const there = who.go(dt, to.x, to.z, 2.9, 8) < 0.16;
      const v = Math.hypot(who.vx, who.vz);
      who.face(dt, d > 1 && v > 0.4 ? Math.atan2(-who.vx, -who.vz) : yaw, 6);
      who.look.set(f.x, f.y, f.z);
      if (there) this.next('take', sport.take.move);
      else if (this.t > 4.5) this.step = 'done';
      return;
    }
    if (this.step === 'take') {
      who.push(dt, 0, 0);
      const { move, by, hands } = sport.take;
      who.look.set(f.x, f.y, f.z);
      if (this.t < move.contact) {
        // What the hand has not reached yet, the shuttle rolls towards it.
        return;
      }
      game.carried = {
        side: this.side,
        by: this.t < hands ? by : 'palm',
        since: Math.max(0, this.t - (this.t < hands ? move.contact : hands)),
      };
      if (this.t < move.seconds - 0.15) return;
      if (this.side === game.serving) this.step = 'done';
      else this.next('turn');
      return;
    }
    if (this.step === 'turn') {
      who.push(dt, 0, 0);
      who.face(dt, game.facing(this.side), 6);
      if (this.t > 0.35) this.next('pass', TOSS_OVER);
      return;
    }
    if (this.step === 'pass') {
      who.push(dt, 0, 0);
      who.face(dt, game.facing(this.side), 6);
      const server = players[game.serving];
      who.look.copy(server.at).setY(stage.court.y + 1.3);
      if (game.carried && this.t >= TOSS_OVER.contact) {
        game.carried = undefined;
        who.palm(0, hand);
        f.place(hand.x, hand.y + 0.03, hand.z);
        spot.set(-0.18, 1.16, -0.42).multiplyScalar(server.solver.scale);
        server.world(spot, to);
        const far = Math.hypot(to.x - hand.x, to.z - hand.z);
        this.fly = Math.min(1.35, 0.55 + far * 0.1);
        solveLaunch(f, [to.x, to.y, to.z], this.fly, this.launch.v);
        f.launch(...this.launch.v);
        this.t = TOSS_OVER.contact;
      }
      if (game.carried) return;
      const left = this.fly - (this.t - TOSS_OVER.contact);
      server.look.set(f.x, f.y, f.z);
      if (left < TAKE_IT.contact && !server.busy)
        server.play(TAKE_IT, Math.max(0, TAKE_IT.contact - left));
      if (left > 0) return;
      game.carried = { side: game.serving, by: 'palm', since: 0 };
      this.step = 'done';
    }
  }
  private next(step: Step, move?: Move) {
    this.step = step;
    this.t = 0;
    if (move) this.game.players[this.side].play(move);
  }
}
