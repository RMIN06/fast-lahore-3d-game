import type { Robot } from '../sports/robot';
import type { FutsalMatch } from './match';

// For tests: somebody who plays futsal for the first time, with the keys only.
// He knows what the picture shows (himself, the ball, the goal, the people and
// the bar over his head) and nothing of the inside: no paths, no chances.

const KEYS = ['pass', 'shoot'] as const;
type Hold = (typeof KEYS)[number];
const CODE: Record<Hold, string> = { pass: 'KeyJ', shoot: 'KeyK' };

export class Beginner {
  /** Looks again and decides about three times a second. */
  private next = 0;
  private way: [number, number] = [0, 0];
  private readonly held = new Set<Hold>();
  private until = 0;
  /** Seconds he keeps the ball before he thinks of a pass. */
  private keeps = 1.5;
  private got = 0;

  constructor(
    private readonly random: () => number,
    private readonly pause = 0.3,
  ) {}

  private key(robot: Robot, k: Hold, down: boolean) {
    if (down === this.held.has(k)) return;
    const look = { yaw: 0, pitch: 0 };
    if (down) {
      this.held.add(k);
      robot.input.down(CODE[k], robot.now * 1000, look);
    } else {
      this.held.delete(k);
      robot.input.up(CODE[k], robot.now * 1000, look);
    }
  }

  play(robot: Robot, g: FutsalMatch) {
    const { now } = robot;
    if (this.held.has('shoot') && now >= this.until)
      this.key(robot, 'shoot', false);
    if (now >= this.next) this.think(robot, g);
    robot.walk(this.way[0], this.way[1], false);
  }

  private think(robot: Robot, g: FutsalMatch) {
    const { now } = robot;
    this.next = now + this.pause * (0.7 + this.random() * 0.6);
    const { stage, you, ball, match } = g;
    // As on the screen: x to the right, y up. You always play to the right.
    const s = match.ends;
    const x = (o: { x: number; z: number }) => stage.a(o.x, o.z) * s,
      y = (o: { x: number; z: number }) => -stage.b(o.x, o.z) * s;
    const me = you.who.at;
    const mine = g.owner === you;
    const sign = (v: number, dead: number) =>
      Math.abs(v) < dead ? 0 : Math.sign(v);
    if (match.restart?.team === 0) {
      // "Hold a direction and press J".
      this.way = [sign(this.random() - 0.5, 0.2), 1];
      if (match.restart.ready) {
        this.key(robot, 'pass', !this.held.has('pass'));
      }
      return;
    }
    if (!mine) {
      this.got = now;
      this.keeps = 0.8 + this.random() * 2;
      // To the ball, and the key for winning it when somebody has it.
      this.way = [sign(y(ball) - y(me), 0.4), sign(x(ball) - x(me), 0.4)];
      this.key(robot, 'pass', g.owner?.team === 1);
      return;
    }
    if (this.held.has('shoot')) return;
    const goal = g.pitch.half - x(me);
    if (goal < 8 && Math.abs(y(me)) < 4.5) {
      // In front of the goal: a corner, and let go about in the green.
      this.way = [this.random() < 0.5 ? 1 : -1, 1];
      this.key(robot, 'shoot', true);
      this.until = now + 0.3 + this.random() * 0.5;
      return;
    }
    if (this.held.has('pass')) this.key(robot, 'pass', false);
    else if (now - this.got > this.keeps) {
      this.key(robot, 'pass', true);
      this.got = now;
    }
    // Towards the goal, away from whoever stands in the way.
    let up = goal < 7 ? -sign(y(me), 1.5) : 0;
    for (const m of g.men)
      if (m.team === 1 && !m.keeper) {
        const dx = x(m.who.at) - x(me),
          dy = y(m.who.at) - y(me);
        if (dx > 0 && dx < 2.5 && Math.abs(dy) < 1.2) up = dy > 0 ? -1 : 1;
      }
    this.way = [up, 1];
  }
}
