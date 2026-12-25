import type { StoryStart } from '../defs';
import type { Vec3 } from '../../minigames/types';
import { usePlayerStore } from '../../state/player-store';
import { WEATHERS } from '../../systems/weather';
import { sunAt, sunTimes } from '../../systems/time';
import { yawTo } from '../../minigames/kit';
import { clearNear, groundAt } from '../kit/ground';
import { capture, film, polaroid } from '../kit/photo';
import { spotOf } from '../kit/places';
import { beside } from '../kit/props';
import { StorySession } from '../kit/stage';
import type { Script, Stage, Step } from '../kit/stage';
import { farewellData } from './data';
import type { FarewellData, Line } from './data';

// The last day: a slow walk with three friends to the places of four years,
// with the sun going down on the way. What the player says comes back at the end.

class LastDay {
  private readonly kept: Record<string, string> = {};
  private readonly sunset = sunTimes().set;

  constructor(
    private readonly s: Stage,
    private readonly data: FarewellData,
  ) {
    s.count = () => data.stops.filter((x) => this.kept[x.id]).length;
  }

  private *lines(lines: readonly Line[]): Step {
    for (const [who, text] of lines)
      yield* this.s.say(this.s.cast.get(who)!, text);
  }

  private *question(id: string, ask: FarewellData['end']['ask']): Step {
    const { s } = this;
    const i = yield* s.ask(
      s.cast.get(ask.who)!,
      ask.text,
      ask.options.map((o) => o.text),
    );
    const o = ask.options[i]!;
    yield* this.lines([o.reply]);
    this.kept[id] = o.keep;
  }

  private follow(on: boolean) {
    this.data.friends.forEach((f, i) => {
      const a = this.s.cast.get(f.id)!;
      a.follows = on ? i : undefined;
      if (!on) a.stop();
    });
  }

  *play(): Script {
    const { s, data, sunset } = this;
    const [firstStop] = data.stops;
    yield* s.chapter(data.intro.title, data.intro.text, () => {
      s.at(data.day, sunset - firstStop!.before - 6, WEATHERS.fair);
      for (const f of data.friends) {
        s.cast.add(f);
        s.cast.gather(f.id, s.feet, 1.6);
      }
    });
    s.kicker = 'The last day';
    yield* this.lines(data.begin);

    for (const stop of data.stops) {
      yield* this.walk(stop.goal, stop.before, spotOf(stop.place).position);
      yield* this.lines(stop.lines);
      yield* this.question(stop.id, stop.ask);
    }
    yield* this.photo();
    const { maghrib, end } = data;
    yield* s.chapter(maghrib.title, maghrib.text, () =>
      s.at(data.day, sunset + end.after, WEATHERS.fair),
    );

    const gate = spotOf(end.place).position;
    s.cast.add(data.guard);
    s.cast.gather(data.guard.id, gate, 1.5);
    yield* this.walk(end.goal, -end.after, gate);
    yield* this.lines(end.guard);
    yield* this.question('end', end.ask);
    for (const card of data.endings.cards)
      yield* s.chapter(
        card.title,
        card.text.replace(/\{(\w+)\}/g, (_, id: string) => this.kept[id]!),
      );
    return { summary: data.endings.summary, score: { places: 5 } };
  }

  /** A blink in which some of the evening passes, and then the way there. */
  private *walk(goal: string, before: number, to: Vec3): Step {
    const { s, data, sunset } = this;
    this.follow(true);
    yield* s.dark(() => s.at(data.day, sunset - before, WEATHERS.fair));
    yield* s.go({ position: to, label: '' }, goal, { near: 3.4 });
    s.goal = '';
    // Let them catch up, and stand together before anybody speaks.
    const friends = data.friends.map((f) => s.cast.get(f.id)!);
    for (let waited = 0; waited < 4; waited += yield)
      if (friends.every((a) => s.distance(a.position) < 4.5)) break;
    this.follow(false);
    this.together(false);
    for (let waited = 0; waited < 2.6; waited += yield)
      if (friends.every((a) => !a.walking)) break;
  }

  /** The three friends side by side before the player. */
  private together(now: boolean) {
    const { s, data } = this;
    const { feet } = s,
      yaw = s.ctx.player.yaw(),
      taken: Vec3[] = [];
    data.friends.forEach(({ id }, i) => {
      const a = s.cast.get(id)!;
      const at = beside(feet, yaw, (i - 1) * 0.95, i === 1 ? 2.3 : 2);
      const spot = clearNear(at, { to: 1.6, avoid: taken, apart: 0.7 });
      a.activity = 'none';
      if (spot) {
        taken.push(spot);
        a.pace = 1.7;
        if (now) a.put(spot, yawTo(spot, feet));
        else a.walk(spot);
      }
      a.face = feet;
    });
  }

  private *photo(): Step {
    const { s, data } = this;
    this.follow(false);
    const pose = data.stops
      .at(-1)!
      .ask.options.findIndex((o) => o.keep === this.kept.ground);
    const middle = s.feet;
    // The sun behind the camera: the low light lies on their faces.
    const [sx, , sz] = sunAt(this.sunset - 11).direction;
    const far = Math.hypot(sx, sz) || 1;
    const to: Vec3 = [sx / far, 0, sz / far],
      side: Vec3 = [-to[2], 0, to[0]];
    const place = (right: number, ahead: number): Vec3 => {
      const x = middle[0] + side[0] * right + to[0] * ahead,
        z = middle[2] + side[2] * right + to[2] * ahead;
      return [x, groundAt(x, z, middle[1]), z];
    };
    const eye = place(0, 4.6);
    eye[1] += 1.45;
    const player = usePlayerStore.getState();
    const { mode } = player;
    let giveBack = () => {};
    s.onEnd(() => usePlayerStore.getState().setMode(mode));
    yield* s.dark(() => {
      player.setMode('third');
      s.still = true;
      const own = place(-0.35, 0);
      s.ctx.player.teleport(own);
      const spots = [place(-1.05, -0.1), place(0.35, 0.05), place(1.05, -0.1)];
      data.friends.forEach((f, i) => {
        const at = spots[i]!;
        const a = s.cast.get(f.id)!;
        const facing = yawTo(at, eye);
        a.put(at, pose === 1 ? facing + (i === 0 ? -0.7 : 0.7) : facing);
        a.face = undefined;
        a.activity = pose === 2 ? 'talk' : 'none';
      });
      s.ctx.player.setYaw(yawTo(own, eye) + (pose === 1 ? -0.5 : 0));
      const aim: Vec3 = [middle[0], middle[1] + 1.02, middle[2]];
      giveBack = film(s, eye, aim);
    });
    s.toast(data.picture.count);
    for (let i = 0; i < 3; i += 1) {
      s.sound('your-turn', 0.35);
      yield* s.wait(0.8);
    }
    const picture = yield* capture(s, 640, 440);
    s.sound('ui-toggle', 0.9);
    yield* s.flash();
    giveBack();
    yield* s.dark(() => {
      s.still = false;
      usePlayerStore.getState().setMode(mode);
      this.together(true);
    });
    yield* s.ask(
      s.cast.get(data.picture.look[0])!,
      `${data.picture.look[1]} ${data.picture.text}`,
      ['Put the phone away'],
      picture ? { picture: polaroid(picture, data.picture.caption) } : {},
    );
  }
}

export const start: StoryStart = (ctx) =>
  new StorySession(ctx, (s) => new LastDay(s, farewellData()).play());
