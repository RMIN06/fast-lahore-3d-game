import type { Robot } from '../sports/robot';
import type { Man, FutsalMatch } from './match';

// For tests: somebody who has played for some evenings. Keys only, and a
// reaction time; he sprints, presses, passes when somebody comes, and lets go
// of the bar about in the green, with an error of his own.

export class Skilled {
  private next = 0;
  private way: [number, number] = [0, 0];
  private holds = false;
  private until = 0;
  private calm = 0;

  constructor(
    private readonly random: () => number,
    private readonly pause = 0.2,
  ) {}

  private hold(robot: Robot, down: boolean) {
    if (down === this.holds) return;
    this.holds = down;
    const { input } = robot,
      look = { yaw: 0, pitch: 0 };
    if (down) input.down('KeyJ', robot.now * 1000, look);
    else input.up('KeyJ', robot.now * 1000, look);
  }

  play(robot: Robot, g: FutsalMatch) {
    if (robot.now >= this.next) this.think(robot, g);
    robot.walk(this.way[0], this.way[1], robot.now > this.until);
  }

  private think(robot: Robot, g: FutsalMatch) {
    const { now } = robot;
    this.next = now + this.pause * (0.7 + this.random() * 0.6);
    if (now < this.until) return;
    const { stage, you, ball, match } = g;
    const s = match.ends;
    // As on the screen: x to the right, y up.
    const at = (o: { x: number; z: number }) =>
      [stage.a(o.x, o.z) * s, -stage.b(o.x, o.z) * s] as const;
    const [x, y] = at(you.who.at);
    const sign = (v: number, dead: number) =>
      Math.abs(v) < dead ? 0 : Math.sign(v);
    const foes = g.men.filter((m) => m.team === 1 && !m.keeper);
    const room = (m: Man) => {
      const [a, b] = at(m.who.at);
      return Math.min(
        ...foes.map((f) => {
          const [c, d] = at(f.who.at);
          return Math.hypot(c - a, d - b);
        }),
      );
    };
    if (match.restart?.team === 0) {
      this.way = [sign(-y, 0.5), 1];
      if (match.restart.ready) this.hold(robot, !this.holds);
      return;
    }
    if (g.owner !== you) {
      const [bx, by] = at(ball);
      this.way = [sign(by - y, 0.3), sign(bx - x, 0.3)];
      this.hold(robot, g.owner?.team !== 0);
      this.calm = now + 0.35;
      return;
    }
    this.hold(robot, false);
    const goal = g.pitch.half - x;
    const near = room(you);
    if (goal < 9 && Math.abs(y) < 5) {
      // The corner away from the keeper, and the middle of the green.
      const keeper = g.men.find((m) => m.team === 1 && m.keeper)!;
      const up = at(keeper.who.at)[1] > 0 ? -1 : 1;
      this.way = [up, 1];
      const long = 0.9 * (0.65 + (this.random() - 0.5) * 0.24);
      robot.charge(now, long, 'KeyK');
      this.until = now + robot.reaction + long + 0.25;
      return;
    }
    if (near < 1.9 && now > this.calm) {
      let best: Man | undefined,
        most = 1.6;
      for (const m of g.men) {
        if (m.team || m.keeper || m === you) continue;
        const worth = Math.min(4, room(m)) + (at(m.who.at)[0] - x) * 0.15;
        if (worth > most) [best, most] = [m, worth];
      }
      if (best) {
        const [mx, my] = at(best.who.at);
        this.way = [sign(my - y, 1), sign(mx - x, 1)];
        this.hold(robot, true);
        this.calm = now + 0.6;
        return;
      }
    }
    // Towards the goal, round whoever stands in the way.
    let up = goal < 9 ? -sign(y, 1.5) : 0;
    for (const f of foes) {
      const [a, b] = at(f.who.at);
      if (a > x && a - x < 3 && Math.abs(b - y) < 1.3)
        up = y < -5 ? 1 : y > 5 || b > y ? -1 : 1;
    }
    this.way = [up, 1];
  }
}
