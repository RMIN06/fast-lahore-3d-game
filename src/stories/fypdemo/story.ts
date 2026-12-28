import { Group, MathUtils, Plane, Vector3 } from 'three';
import type { Ray } from 'three';
import type { ClassroomHud } from '../../minigames/classroom/hud';
import { Pointing } from '../../minigames/free/pointing';
import { Puffs } from '../../minigames/board/puffs';
import { EASY, CHEER, DISMAY } from '../../minigames/sports/motion';
import {
  CLAP,
  EXPLAIN,
  NOD,
  POINT,
  SHAKE,
} from '../../minigames/classroom/poses';
import type { Athlete } from '../../minigames/sports/athlete';
import type {
  MiniGameContext,
  MiniGameHud,
  MiniGameResult,
  Session,
} from '../../minigames/types';
import { reward } from '../../state/conduct-store';
import { fxLoop, fxPlay, fxWant } from '../../fx/sound';
import type { FxLoop } from '../../fx/sound';
import { clearFx, heartbeat, lookTo, shake } from '../../fx/screen';
import { freeRow } from '../kit/hall';
import type { StoryStart } from '../defs';
import { FilmSet, facing, handTo, headless, pose, smooth } from '../scene/set';
import { Drops } from '../scene/tube';
import { Bench, TABLE } from './bench';
import { BusMachine } from './bus';
import { ChaiMachine } from './chai';
import { fypData } from './data';
import type { FypData, Project } from './data';
import { Judges } from './judges';
import { SWITCH } from './machine';
import type { Machine, Part, Stage } from './machine';
import { PlantMachine } from './plant';
import { pointsOf, SHOCK, TIME } from './rules';

// The day of the final-year project: five things are broken, three judges are
// on their way, and the switch comes first.

type Act = 'work' | 'greet' | 'show' | 'faces' | 'ask' | 'reply' | 'over';
type Row = [number, number, number, number];
type Keys = NonNullable<MiniGameHud['keys']>;
/** The keys that do something now, for each kind of repair and each moment. */
const HOLD = 'Hold left mouse';
const REPAIR: Readonly<Record<Part['job']['verb'], Keys>> = {
  plug: [[HOLD, 'pull to the socket']],
  tape: [[HOLD, 'pull along the crack']],
  screw: [[HOLD, 'circle clockwise']],
  turn: [
    [HOLD, 'turn it'],
    ['Let go', 'on the green mark'],
  ],
  press: [
    [HOLD, 'press it down'],
    ['Let go', 'in the green'],
  ],
};
const KEYS = {
  none: [],
  off: [['Left click', 'red switch: power off']],
  find: [
    ['Mouse', 'go to an arrow'],
    [HOLD, 'repair it'],
  ],
  start: [['Left click', 'red switch: power on']],
  answer: [['1–3', 'give your answer']],
} as const satisfies Record<string, Keys>;
/** The mouse takes what is this near to it (m). */
const NEAR = 0.075;
/** The body stands lower than the floor: only the arms are in the picture. */
const SUNK = 0.44;

const MACHINES = { chai: ChaiMachine, bus: BusMachine, plant: PlantMachine };

/** Facts for friends: sparks from here on. */
const SPARKS = 10;

export class ProjectDemo implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  readonly set: FilmSet;
  readonly project: Project;
  readonly machine: Machine;
  readonly judges: Judges;
  private readonly data: FypData = fypData();
  private readonly bench: Bench;
  private readonly root = new Group();
  private readonly top = new Group();
  private readonly point: Pointing;
  private readonly you: Athlete;
  private readonly zoya: Athlete;
  private readonly hamza: Athlete;
  private readonly rivals: Athlete[] = [];
  private readonly drops: Drops;
  private readonly sparks: Drops;
  private readonly steam = new Puffs(48, '#ffffff', 0.55);
  private readonly hum: FxLoop;
  private readonly tape: FxLoop;
  private readonly stage: Stage;
  act_: Act = 'work';
  private t = 0;
  /** The strip has power. */
  on = true;
  sparksMade = 0;
  grabbed: Part | undefined;
  private hot: Part | 'switch' | undefined;
  private hand: Row = [0, 0.2, 0.9, -0.4];
  private left: Row = [0, -0.25, 0.9, -0.35];
  /** Where the hand wants to be (table top frame). */
  private readonly want = new Vector3(0.15, 0.12, 0.15);
  private readonly mouse = new Vector3(0.15, 0.12, 0.15);
  private jerk = 0;
  private readonly eye = new Vector3();
  private readonly look = new Vector3();
  private readonly last = new Vector3();
  private readonly tmp = new Vector3();
  private readonly tmp2 = new Vector3();
  private readonly tool = new Vector3();
  private readonly plane = new Plane();
  private bodyX = 0.1;
  private zoom = 0;
  private readonly focus = new Vector3();
  private taped = 0;
  private asked: Project['questions'][number];
  private asker = 0;
  picked: number | undefined;
  private over: MiniGameResult | undefined;
  private forced = false;
  private said = 0;

  constructor(
    private readonly ctx: MiniGameContext,
    mode: string,
  ) {
    fxWant('demo');
    const { data } = this;
    this.project =
      data.projects.find((p) => p.id === mode) ?? data.projects[0]!;
    const row = freeRow(data.hall, 3, 3.6, 4.6);
    if (!row) throw new Error(`No room for three tables in ${data.hall}`);
    this.set = new FilmSet(ctx);
    const { set, root, top, project } = this;
    // You stand behind the middle table; left and right as you see them.
    const mine = row[1]!;
    root.position.set(...mine.at);
    root.rotation.y = mine.yaw;
    top.position.y = TABLE;
    root.add(top);
    set.group.add(root);
    root.updateMatrixWorld(true);
    const side = (p: (typeof row)[number]) =>
      root.worldToLocal(this.tmp.set(...p.at)).x;
    const patches = [...row].sort((a, b) => side(a) - side(b));
    this.bench = new Bench(
      set,
      patches,
      { title: project.title, line: project.line, points: project.poster },
      project.rivals,
    );
    set.bring(...mine.at);
    const [mx, my, mz] = mine.at;
    set.curtain(
      ([x, y, z]) => Math.abs(y - my) < 2 && Math.hypot(x - mx, z - mz) < 8.5,
    );

    this.you = set.person('you', 'male', set.avatar.outfitColor, EASY, {
      you: true,
    });
    const [zoya, hamza] = data.people.team;
    this.zoya = set.person('demo:zoya', zoya!.body, '#c8578a', EASY, {
      person: 'student_f2',
    });
    this.hamza = set.person('demo:hamza', hamza!.body, '#4c7a52', EASY, {
      person: 'student_m3',
    });
    this.stand(this.zoya, 1.2, -0.12, 0, 0);
    this.stand(this.hamza, -1.22, -0.16, 0, 0);
    data.people.rivals.forEach((p, i) => {
      const who = set.person(
        `demo:${p.id}`,
        p.body,
        ['#d9a441', '#5b6fa8', '#9a4b3a', '#4f8f8a'][i]!,
        EASY,
        {
          person: (
            ['student_f1', 'student_m1', 'student_m4', 'student_f2'] as const
          )[i]!,
        },
      );
      this.stand(
        who,
        (i < 2 ? 4 : -4) + (i % 2 ? 0.45 : -0.4),
        0.72,
        i < 2 ? 4 : -4,
        -1.5,
      );
      this.rivals.push(who);
    });
    this.judges = new Judges(
      set,
      this.bench.kit,
      data,
      (x, y, z, out) => root.localToWorld(out.set(x, y, z)),
      (stop) => this.near(stop),
      ctx.random,
    );
    this.machine = new MACHINES[project.id](set, project);
    top.add(this.machine.group);
    this.machine.group.add(this.steam.points);
    this.drops = new Drops(
      620,
      project.id === 'chai' ? '#a9642f' : '#7cc0dd',
      ctx.random,
    );
    this.sparks = new Drops(60, '#ffe27a', ctx.random);
    this.sparks.mesh.material.emissive.set('#ffc23a');
    this.sparks.mesh.material.emissiveIntensity = 2;
    this.drops.floor = this.sparks.floor = this.floor;
    set.group.add(this.drops.mesh, this.sparks.mesh);

    this.you.play(
      pose(
        {
          handR: [this.hand],
          handL: [this.left],
          elbowR: [[0, 0.9, -0.45, 0.2]],
          elbowL: [[0, -0.9, -0.45, 0.2]],
          dir: [[0, -0.35, 0.3, -0.9]],
          face: [[0, -0.6, -0.75, 0]],
          spine: [[0, 0.22, 0, 0]],
          reach: [[0, 1, 1]],
          curl: [[0, 0.3, 0.5]],
        },
        0.1,
      ),
    );
    this.hum = fxLoop('fx-demo-motor', {
      gain: 0.12,
      rate: 0.6,
      at: this.at(0, 0.2, 0),
    });
    this.tape = fxLoop('fx-demo-tape', { gain: 0 });
    this.stage = {
      set,
      judges: this.judges.people,
      zoya: this.zoya,
      hamza: this.hamza,
      drops: this.drops,
      steam: this.steam,
      random: ctx.random,
      world: (p, out) => {
        const w = this.tmp2.copy(p);
        this.top.localToWorld(w);
        if (out) out.copy(w);
        return [w.x, w.y, w.z];
      },
      stain: (who) => this.judges.stain(who, this.bench.kit),
      play: (id, at, gain = 1, rate = 1) =>
        void fxPlay(`fx-demo-${id}`, {
          gain,
          rate,
          ...(at ? { at: this.at(at.x, at.y, at.z) } : {}),
        }),
      say: (who, text) => this.judge(who, text, 'shout'),
    };
    const q = project.questions;
    this.asked =
      q[
        Math.floor((ctx.luck?.('question') ?? ctx.random)() * q.length) %
          q.length
      ]!;
    this.asker = Math.floor(ctx.random() * 3) % 3;
    this.bench.turn(true);
    this.point = new Pointing(ctx, {
      move: (ray) => this.move(ray),
      press: (ray) => this.press(ray),
      release: () => this.release(),
    });
    set.say(zoya!.name, data.start[0]!, this.zoya, 'shout');
    this.placeYou();
  }

  // ------------------------------------------------------------------ places

  private at(x: number, y: number, z: number): [number, number, number] {
    const w = this.top.localToWorld(this.tmp2.set(x, y, z));
    return [w.x, w.y, w.z];
  }
  private readonly floor = (x: number, z: number) => {
    const p = this.root.worldToLocal(this.tmp2.set(x, this.root.position.y, z));
    const table = Math.abs(p.x) < 0.9 && Math.abs(p.z) < 0.38;
    return this.root.position.y + (table ? TABLE : 0);
  };
  /** Somebody stands at x, z of the frame and looks at another place in it. */
  private stand(
    who: Athlete,
    x: number,
    z: number,
    lookX: number,
    lookZ: number,
  ) {
    const a = this.root.localToWorld(this.tmp.set(x, 0, z));
    const { x: ax, y: ay, z: az } = a;
    const b = this.root.localToWorld(this.tmp.set(lookX, 1, lookZ));
    who.place(ax, ay, az, facing(ax, az, b.x, b.z));
    who.look.copy(b);
  }
  private placeYou() {
    const p = this.root.localToWorld(this.tmp.set(this.bodyX, -SUNK, 0.68));
    // `place` stops every motion: the working hands come after it.
    const { motion } = this.you;
    this.you.place(p.x, p.y, p.z, this.root.rotation.y);
    if (motion) this.you.play(motion);
  }

  // ------------------------------------------------------------------- mouse

  /** Where the ray meets a plane of the table top frame. */
  private hit(ray: Ray, flat: boolean, at: Vector3, out: Vector3): boolean {
    const n = this.tmp.set(0, flat ? 1 : 0, flat ? 0 : 1);
    n.transformDirection(this.top.matrixWorld);
    this.top.localToWorld(out.copy(at));
    this.plane.setFromNormalAndCoplanarPoint(n, out);
    if (!ray.intersectPlane(this.plane, out)) return false;
    this.top.worldToLocal(out);
    return true;
  }
  private away(ray: Ray, at: Vector3) {
    return Math.sqrt(
      ray.distanceSqToPoint(this.top.localToWorld(this.tmp.copy(at))),
    );
  }
  private pick(ray: Ray): Part | 'switch' | undefined {
    let best: Part | 'switch' | undefined,
      least = NEAR;
    const d = this.away(ray, SWITCH);
    if (d < 0.045) {
      least = d;
      best = 'switch';
    }
    for (const p of this.machine.parts) {
      if (p.done) continue;
      let e = this.away(ray, p.thing.visible ? p.thing.position : p.at);
      if (p.ends)
        for (const end of p.ends) e = Math.min(e, this.away(ray, end));
      if (e < least) {
        least = e;
        best = p;
      }
    }
    return best;
  }

  move(ray: Ray) {
    if (this.act_ !== 'work') return;
    const { grabbed: p, mouse } = this;
    if (!p) {
      this.hot = this.pick(ray);
      if (this.hit(ray, true, this.tmp2.set(0, 0.1, 0), mouse)) {
        mouse.x = MathUtils.clamp(mouse.x, -0.8, 0.85);
        mouse.z = MathUtils.clamp(mouse.z, -0.2, 0.36);
      }
      return;
    }
    const { verb } = p.job;
    if (verb === 'plug') {
      if (!this.hit(ray, true, this.tmp2.set(0, 0.07, 0), mouse)) return;
      p.thing.position.set(
        MathUtils.clamp(mouse.x, -0.8, 0.86),
        0.07,
        MathUtils.clamp(mouse.z, -0.3, 0.37),
      );
      p.thing.rotation.z = 0;
      const s = p.lift!;
      if (
        // Wide enough for a hand that points at the picture of the socket,
        // which lies a little under the plug.
        Math.hypot(p.thing.position.x - s.x, p.thing.position.z - s.z) < 0.07
      ) {
        p.thing.position.copy(s);
        this.finish(p, 'plug');
      }
    } else if (verb === 'screw' || verb === 'turn') {
      if (!this.hit(ray, false, p.at, mouse)) return;
      const x = mouse.x - p.at.x,
        y = mouse.y - p.at.y;
      if (p.screw) {
        const teeth = p.screw.drag(x, y);
        if (teeth)
          this.stage.play('ratchet', p.at, 0.8, 0.9 + 0.35 * p.screw.share);
        if (p.screw.done) this.finish(p, 'tight');
      } else if (p.knob) {
        this.taped += p.knob.drag(x, y);
        if (this.taped > 0.35) {
          this.taped = 0;
          this.stage.play('squeak', p.at, 0.5);
        }
      }
    } else if (verb === 'tape' && p.ends && p.tape) {
      const [a, b] = p.ends;
      if (!this.hit(ray, Math.abs(a.y - b.y) < 0.004, a, mouse)) return;
      const along = this.tmp.subVectors(b, a);
      const l = along.length();
      along.divideScalar(l);
      const to = this.tmp2.subVectors(mouse, a);
      const t = to.dot(along);
      const aside = Math.sqrt(Math.max(0, to.lengthSq() - t * t));
      if (p.tape.drag(t / l, aside)) this.taped = 0.16;
      if (p.tape.done) this.finish(p, 'tear');
    }
  }

  press(ray: Ray) {
    if (this.act_ !== 'work') return;
    this.move(ray);
    const p = this.pick(ray);
    if (!p) return;
    if (p === 'switch') return this.toggle();
    if (this.on) return this.shock(p);
    this.grabbed = p;
    this.taped = 0;
    p.push?.press();
    this.focus.copy(p.at);
    this.move(ray);
  }

  release() {
    const p = this.grabbed;
    this.grabbed = undefined;
    this.tape.set({ gain: 0 });
    if (!p || p.done) return;
    p.screw?.release();
    if (p.knob && p.knob.release()) this.finish(p, 'tight');
    if (p.push) {
      const v = p.push.value;
      if (p.push.release()) this.finish(p, 'press');
      else if (v > 0.2) {
        this.stage.play('squeak', p.at, 0.8, 1.2);
        this.set.talk.cheer(
          v > 0.8 ? 'Too hard! It jumps off.' : 'A little longer.',
          false,
          1,
        );
      }
    }
    if (p.home) {
      p.thing.position.copy(p.home);
      p.thing.rotation.z = 1.35;
    }
  }

  /** Parts repaired by you (0 to 4) and your sparks (from SPARKS), for friends. */
  private readonly facts: number[] = [];
  forFriends() {
    return this.facts;
  }
  /** One machine for all: a part is repaired only once, and every bang is heard. */
  fromFriend(fact: number, name: string) {
    if (this.act_ !== 'work') return true;
    if (fact >= SPARKS) {
      this.hurry();
      this.set.talk.cheer(`${name} touched a live wire!`, false, 1.6);
      return true;
    }
    const p = this.machine.parts[fact];
    if (!p || p.done) return true;
    const { grabbed } = this;
    this.repaired(p, 'tight');
    // Your own hand stays where it is, unless it was the same part.
    if (grabbed !== p) this.grabbed = grabbed;
    this.set.talk.cheer(`${name}: ${this.fixed} of 5 done`, true, 1.6);
    return true;
  }
  private finish(p: Part, sound: string) {
    this.facts.push(this.machine.parts.indexOf(p));
    this.repaired(p, sound);
  }
  /** The judges have heard that, and come sooner. */
  private hurry() {
    this.judges.t = Math.min(
      TIME - 1.5,
      this.judges.t + SHOCK * (this.judges.t < TIME - 10 ? 1 : 0),
    );
  }
  private repaired(p: Part, sound: string) {
    p.done = true;
    if (p.tape) p.tape.share = 1;
    if (p.screw) p.screw.turned = Math.PI * 5;
    this.grabbed = undefined;
    this.tape.set({ gain: 0 });
    this.stage.play(sound, p.at, 1);
    const n = this.fixed;
    if (n === 5) this.zoyaSays(this.data.ready, true);
    else {
      this.set.talk.cheer(
        this.data.fixed[(n - 1) % this.data.fixed.length]!,
        true,
        1,
      );
      (n % 2 ? this.hamza : this.zoya).play(NOD);
    }
  }
  get fixed() {
    let n = 0;
    for (const p of this.machine.parts) if (p.done) n += 1;
    return n;
  }

  private toggle() {
    this.on = !this.on;
    this.bench.turn(this.on);
    this.stage.play('switch', SWITCH, 1);
    this.hum.set({ gain: this.on ? 0.12 : 0 });
    if (!this.on && this.said < 1) {
      this.said = 1;
      this.zoyaSays('Off. Good. Now the red arrows!');
    }
    if (this.on && this.fixed === 5) {
      // Everything works: why wait?
      this.set.say(
        this.data.people.team[1]!.name,
        'Ready! Please, come and see!',
        this.hamza,
        'shout',
      );
      this.hamza.play(POINT);
      this.judges.call();
      this.called = true;
    }
  }
  private called = false;

  /** A hand on something that has power. */
  private shock(p: Part) {
    this.sparksMade += 1;
    this.facts.push(SPARKS + this.sparksMade);
    this.jerk = 0.7;
    this.hurry();
    this.stage.play('spark', p.at, 1);
    this.stage.world(p.at, this.tmp);
    this.sparks.emit(this.tmp, 0, 1.6, 0.3, 26, 3, 0.004);
    shake(0.03, 0.35);
    lookTo({ white: 0.4 }, 0.04);
    this.flash = 0.09;
    this.zoyaSays(
      this.data.spark[(this.sparksMade - 1) % this.data.spark.length]!,
      true,
    );
    this.zoya.play(DISMAY);
  }
  private flash = 0;

  // ------------------------------------------------------------------- words

  private zoyaSays(text: string, loud = false) {
    this.set.say(
      this.data.people.team[0]!.name,
      text,
      this.zoya,
      loud ? 'shout' : 'say',
    );
  }
  private judge(i: number, text: string, tone: 'say' | 'shout' = 'say') {
    this.set.say(
      this.data.people.judges[i]!.name,
      text,
      this.judges.people[i],
      tone,
    );
  }
  private near(stop: number) {
    const { data } = this;
    if (stop < 3) {
      this.judge(stop, data.stops[stop]!);
      this.rivals[stop === 0 ? 0 : 2]?.play(EXPLAIN);
      this.warn = 3.2;
      this.glance = 2.1;
      this.warning = data.near[stop]!;
    }
    if (stop === 2) heartbeat(92, 0.6);
    if (stop === 3) heartbeat(0, 0);
  }
  private warn = 0;
  /** Seconds left of a look at the judges. */
  private glance = 0;
  private turned = 0;
  private warning = '';

  // ------------------------------------------------------------------- frame

  update(dt: number) {
    this.t += dt;
    const { ctx } = this;
    for (let i = 0; i < 3; i += 1)
      if (ctx.input.consume(`choice${(i + 1) as 1}`)) this.choose(i);
    if (this.flash > 0 && (this.flash -= dt) <= 0) lookTo({ white: 0 }, 0.25);
    if (this.warn > 0 && (this.warn -= dt) <= 0 && this.act_ === 'work')
      this.zoyaSays(this.warning, this.judges.leg > 1);
    const { act_ } = this;
    // Hidden behind the Esc menu.
    this.you.root.visible = true;
    if (act_ === 'work') this.work(dt);
    else {
      this.judges.update(dt, act_ === 'greet');
      this.play(dt);
    }
    // First the switch, then the parts, then the switch again.
    this.machine.update(
      dt,
      this.grabbed,
      this.act_ !== 'work' || this.called
        ? undefined
        : this.on || this.fixed === 5
          ? 'switch'
          : 'parts',
    );
    this.bench.update(dt);
    this.steam.update(dt);
    this.drops.update(dt);
    this.sparks.update(dt);
    this.set.update(dt);
  }

  private work(dt: number) {
    const { judges, grabbed: p, want, mouse } = this;
    judges.update(dt);
    if (this.jerk > 0) this.jerk -= dt;
    // The hand: at the mouse, or exactly on what it holds.
    if (p) {
      if (p.job.verb === 'plug')
        want.copy(p.thing.position).setY(p.thing.position.y + 0.05);
      else if (p.ends && p.tape)
        want
          .lerpVectors(p.ends[0], p.ends[1], p.tape.share)
          .add(this.tmp.set(0.02, 0.03, 0.04));
      else if (p.push)
        want.copy(p.thing.position).add(this.tmp.set(0, 0.055, 0.02));
      else {
        const a = p.screw ? -p.screw.turned : (p.knob?.off ?? 0);
        want
          .copy(p.at)
          .add(
            this.tmp.set(
              0.012 * Math.cos(a),
              0.012 * Math.sin(a),
              p.screw ? 0.17 : 0.06,
            ),
          );
      }
    } else want.copy(mouse).setY(0.13);
    this.bench.tools(
      1 - Math.exp(-16 * dt),
      p?.ends
        ? this.tool.copy(want).add(this.tmp.set(0, -0.015, 0))
        : undefined,
      p?.screw
        ? this.tool.copy(p.at).add(this.tmp.set(0, 0, 0.012))
        : undefined,
      p?.screw ? -p.screw.turned : 0,
    );
    if (this.jerk > 0)
      want.add(
        this.tmp.set(
          0.05 * Math.sin(this.t * 60),
          0.2 * this.jerk,
          0.2 * this.jerk,
        ),
      );
    const x = MathUtils.clamp(want.x * 0.75 - 0.08, -0.5, 0.5);
    this.bodyX += (x - this.bodyX) * Math.min(1, dt * 7);
    this.reach(this.hand, want.x, want.y + 0.02, want.z + 0.05, dt, 22);
    this.reach(this.left, this.bodyX - 0.3, 0.04, 0.3, dt, 9);
    const b = this.root.localToWorld(this.tmp.set(this.bodyX, -SUNK, 0.68));
    this.you.follow(dt, b.x, b.z);
    headless(this.you);
    if (p?.tape) {
      this.taped -= dt;
      this.tape.set({ gain: this.taped > 0 ? 1 : 0 });
    }
    for (const who of [this.zoya, this.hamza])
      this.root.localToWorld(who.look.set(want.x, TABLE + 0.1, want.z));
    if (p?.push) p.push.update(dt);
    for (const q of this.machine.parts)
      if (q !== p && q.push && !q.done) q.push.update(dt);

    // Loose wires spit while the power is on.
    if (this.on && !this.fixed && this.ctx.random() < dt * 0.7) {
      this.stage.world(this.machine.parts[0]!.at, this.tmp);
      this.sparks.emit(this.tmp, 0, 0.9, 0, 5, 1, 0.003);
      this.stage.play('spark', this.machine.parts[0]!.at, 0.12, 1.3);
    }

    // The picture leans in to what the hand does; the hall stays in sight.
    const close = p ? (p.home || p.ends ? 0.16 : 0.3) : 0;
    this.zoom += (close - this.zoom) * Math.min(1, dt * 5);
    this.eye.set(this.bodyX * 0.4, 0.9, 0.74).lerp(this.focus, this.zoom);
    // Low enough that the knob at the front edge is in the picture, and the
    // sockets lie above the keys in the corner.
    this.look
      .set(this.bodyX * 0.5, 0.1, -0.2)
      .lerp(this.focus, this.zoom * 1.5);
    // The judges are at a neighbour's table: a look over the shoulder.
    if (p) this.glance = 0;
    else if (this.glance > 0) this.glance = Math.max(0, this.glance - dt);
    const aside = this.glance > 0.45 ? 1 : 0;
    this.turned += (aside - this.turned) * Math.min(1, dt * (p ? 12 : 5));
    if (this.turned > 0.01) {
      this.top.worldToLocal(this.tmp.copy(judges.at));
      const k = smooth(this.turned);
      this.look.lerp(this.tmp.setY(0.45), 0.93 * k);
      // One leans over the table: past Zoya or Hamza, not into the shoulder.
      this.eye.lerp(
        this.tmp.set(0.62 * MathUtils.clamp(this.tmp.x, -1, 1), 0.98, -0.45),
        k,
      );
    }
    this.film(dt, 62 - 12 * this.turned, 6);
    if (judges.leg === 3 && judges.stands) {
      this.forced = !(this.on && this.fixed === 5);
      this.release();
      this.go('greet');
      this.judge(0, this.data.arrive);
      this.asideAll();
    }
  }

  private reach(
    row: Row,
    x: number,
    y: number,
    z: number,
    dt: number,
    rate: number,
  ) {
    const [, a, b, c] = row;
    this.top.localToWorld(this.tmp.set(x, y, z));
    handTo(this.you, row, this.tmp.x, this.tmp.y, this.tmp.z);
    const k = 1 - Math.exp(-rate * dt);
    row[1] = a + (row[1] - a) * k;
    row[2] = b + (row[2] - b) * k;
    row[3] = c + (row[3] - c) * k;
  }

  private film(dt: number, fov: number, rate: number) {
    // A new camera is a cut, not a flight.
    if (this.last.distanceToSquared(this.eye) > 0.12) this.set.cut();
    this.last.copy(this.eye);
    this.set.film(
      dt,
      this.top.localToWorld(this.eye),
      this.top.localToWorld(this.look),
      fov,
      rate,
    );
  }

  /** Nobody stands between the judges and the machine. */
  private asideAll() {
    headless(this.you, false);
    this.you.motion = undefined;
    this.stand(this.you, -1.3, 0.12, 0, -0.6);
    this.stand(this.hamza, -1.75, 0.42, 0, -0.6);
    this.stand(this.zoya, 1.3, 0.2, 0, -0.6);
    this.you.stand(EASY);
  }

  private go(act: Act) {
    this.act_ = act;
    this.t = 0;
    this.set.cut();
  }

  private play(dt: number) {
    const { t, eye, look, machine, stage, data } = this;
    const { act_ } = this;
    if (act_ === 'greet') {
      eye.set(0.1, 0.92 - 0.02 * t, 1.25);
      look.set(0, 0.62, -1.5);
      this.film(dt, 46, 5);
      if (t > 1.6 && this.forced && !this.on) {
        this.on = true;
        this.bench.turn(true);
        stage.play('switch', SWITCH);
        this.zoyaSays(data.forced, true);
      }
      if (t > (this.forced ? 3.6 : 2.2)) {
        this.hum.set({ gain: 0 });
        machine.begin(stage);
        // She has put her handbag down; the bus knows where.
        if (this.project.id === 'bus' && machine.broken)
          this.judges.bag.visible = false;
        this.go('show');
      }
    } else if (act_ === 'show') {
      machine.show(dt, t, stage);
      const { machine: m } = this;
      if (m instanceof PlantMachine && m.hasGlasses)
        this.judges.glasses.scale.setScalar(1e-3);
      const fov = machine.film(t, eye, look);
      for (const who of [
        this.you,
        this.zoya,
        this.hamza,
        ...this.judges.people,
      ])
        this.root.localToWorld(
          who.look.set(machine.group.position.x, TABLE + 0.25, 0),
        );
      this.film(dt, fov, 7);
      if (t > machine.seconds) {
        machine.stop();
        this.go('faces');
        const good = !machine.broken;
        this.judges.people.forEach((j, i) =>
          j.play(good ? (i === 1 ? NOD : CLAP) : i === 0 ? SHAKE : NOD),
        );
        this.you.play(good ? CHEER : DISMAY);
        this.judge(
          good ? 1 : 2,
          good ? this.project.good[1]! : 'Well. We will not forget it.',
        );
      }
    } else if (act_ === 'faces') {
      eye.set(0.35 - 0.05 * t, 0.86, -0.2);
      look.set(0, 0.7, -1.6);
      this.film(dt, 52, 5);
      this.eyesOn(this.you);
      if (t > 3.2) this.go('ask');
    } else if (act_ === 'ask' || act_ === 'reply') {
      const x = (this.asker - 1) * 0.6;
      eye.set(x * 0.5 - 0.15, 0.84, -0.62);
      look.set(x * 0.95, 0.72, -1.6);
      this.film(dt, 46, 5);
      this.root.localToWorld(
        this.judges.people[this.asker]!.look.set(
          x * 0.5 - 0.15,
          TABLE + 0.84,
          -0.6,
        ),
      );
      if (act_ === 'reply' && t > 3.8) this.end();
    }
  }
  private eyesOn(who: Athlete) {
    for (const j of this.judges.people)
      j.look.set(who.at.x, who.at.y + 1.5, who.at.z);
  }

  choose(i: number) {
    if (
      this.act_ !== 'ask' ||
      this.picked !== undefined ||
      !this.asked.options[i]
    )
      return;
    this.picked = i;
    const a = this.asked.options[i];
    this.act_ = 'reply';
    this.t = 0;
    this.judge(this.asker, a.reply);
    const j = this.judges.people[this.asker]!;
    j.play(a.score > 0 ? NOD : SHAKE);
    fxPlay('fx-demo-scribble', { delay: 1 });
  }

  private end() {
    if (this.over) return;
    this.act_ = 'over';
    const fixed = 5 - this.machine.broken;
    const answer = this.asked.options[this.picked ?? 0]!.score;
    const points = pointsOf(fixed, answer, this.sparksMade);
    const { endings } = this.data;
    const end = endings.find((e) => points >= e.from) ?? endings.at(-1)!;
    reward({
      mission: 'fypdemo',
      points: 10,
      bombs: 1,
      text: 'Mission done: +1 bomb',
    });
    this.over = {
      summary: end.title,
      score: { repaired: fixed, answer, sparks: this.sparksMade },
      details: [
        end.text,
        `Repaired: ${fixed} of 5`,
        this.sparksMade
          ? `Sparks: ${this.sparksMade}. The switch comes first!`
          : 'No sparks: the switch came first.',
      ],
    };
  }

  /** Seconds behind the start card and the Esc menu: no act goes on there. */
  private waited = 0;
  /** Behind the start card the camera looks at the machine. */
  whileCard(dt: number) {
    const a = (this.waited += dt);
    // Your own head would hide the machine.
    this.you.root.visible = false;
    this.eye.set(Math.sin(a * 0.2) * 0.5, 0.72, 1.15);
    this.look.set(0, 0.24, -0.1);
    this.film(dt, 46, 3);
    this.machine.update(dt);
    this.bench.update(dt);
    this.set.update(dt);
    this.last.set(9, 9, 9);
  }

  private get goal(): string {
    const { act_, grabbed: p, hot } = this;
    if (act_ === 'greet') return 'They are here.';
    if (act_ === 'show') return this.machine.broken ? 'Oh no…' : 'It works!';
    if (act_ === 'faces' || act_ === 'reply' || act_ === 'over') return '';
    if (act_ === 'ask') return 'Give an honest answer';
    if (this.called) return 'The judges are coming to you';
    if (this.fixed === 5)
      return this.on ? 'Ready!' : 'Everything is repaired. Switch it on!';
    if (this.on) return 'First of all: click the red switch, power off';
    if (p) return p.job.how;
    if (hot && hot !== 'switch' && !hot.done)
      return `${hot.job.fault}. ${hot.job.how}`;
    const left = 5 - this.fixed;
    return left === 1
      ? 'One red arrow is left. Repair it'
      : `Repair what the ${left} red arrows show`;
  }

  private get keys(): Keys {
    const { act_, grabbed, hot } = this;
    if (act_ === 'ask') return KEYS.answer;
    if (act_ !== 'work' || this.called) return KEYS.none;
    if (this.fixed === 5) return this.on ? KEYS.none : KEYS.start;
    if (this.on) return KEYS.off;
    const p = grabbed ?? (hot === 'switch' ? undefined : hot);
    return p && !p.done ? REPAIR[p.job.verb] : KEYS.find;
  }

  hud(): MiniGameHud {
    const { act_, judges, set } = this;
    const { talk } = set;
    const works = act_ === 'work';
    const left = Math.max(0, TIME - judges.t);
    const classroom: ClassroomHud = {
      chips: works
        ? [
            { label: 'Repaired', value: `${this.fixed} of 5` },
            {
              label: 'Power',
              value: this.on ? 'On' : 'Off',
              hot: this.on && this.fixed < 5,
            },
          ]
        : [],
      ...(works && !this.called
        ? { clock: { left, total: TIME, label: 'Judges' } }
        : {}),
      meters: [],
      captions: act_ === 'ask' ? [] : talk.shown,
      ...(act_ === 'ask'
        ? {
            question: {
              text: `${this.data.people.judges[this.asker]!.name}: ${this.asked.text}`,
              options: this.asked.options.map((o) => o.text),
              left: 1,
            },
          }
        : {}),
      toast: talk.toast,
      keys: [],
      compact: true,
      state:
        act_ === 'work' ? `work:${this.fixed}:${this.on ? 'on' : 'off'}` : act_,
    };
    return {
      score: `${this.fixed} of 5 repaired`,
      status: this.project.title,
      help: 'Esc pauses',
      goal: this.goal,
      keys: this.keys,
      classroom,
    };
  }

  result() {
    return this.over;
  }

  dispose() {
    this.point.dispose();
    this.machine.stop();
    this.hum.stop(0.2);
    this.tape.stop(0.1);
    this.steam.dispose();
    this.drops.dispose();
    this.sparks.dispose();
    this.set.dispose();
    heartbeat(0, 0);
    clearFx();
  }
}

export const start: StoryStart = (ctx, mode) => {
  const demo = new ProjectDemo(ctx, mode);
  // For films and hand tests on the developer's computer only.
  if (import.meta.env.DEV) (globalThis as { demo?: ProjectDemo }).demo = demo;
  return demo;
};
