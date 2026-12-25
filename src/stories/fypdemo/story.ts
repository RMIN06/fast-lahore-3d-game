import { Group } from 'three';
import type { Session, Vec3 } from '../../minigames/types';
import { yawTo } from '../../minigames/kit';
import { freeRow } from '../kit/hall';
import type { Patch } from '../kit/hall';
import { spotOf } from '../kit/places';
import { beside, Props } from '../kit/props';
import { StorySession } from '../kit/stage';
import type { Script, Stage, Step } from '../kit/stage';
import type { StoryStart } from '../defs';
import { fypData } from './data';
import type { FypData } from './data';
import { PARTS, shuffledCode, total } from './demos';
import type { Marks, Part } from './demos';
import { drawDemo, drawPoster } from './screen';

// Final-year project demo: three tables in a hall. While the judges are at the
// other two, the player looks for the faults in the running demo; then they
// come over, look at it and ask.

/** Floor for one table with its people behind and visitors in front (m). */
const WIDTH = 3.6,
  DEPTH = 4.6;
const TABLE = 0.76;
const COLORS = ['#1b6f8a', '#8a3b2c', '#3f7a45'];
/** Tables in the order the judges visit them; the player's is in the middle. */
const FIRST = 0,
  MINE = 1,
  LAST = 2;

/** A table with cloth, monitor, laptop and poster. */
function table(
  s: Stage,
  props: Props,
  patch: Patch,
  color: string,
  poster: { title: string; line: string; points: readonly string[] },
  paint: (g: CanvasRenderingContext2D, w: number, h: number) => void,
) {
  const { at, yaw } = patch;
  props.solid([1.9, 1, 0.8], [at[0], at[1] + 0.5, at[2]], yaw);
  if (!s.drawn) return undefined;
  const stand = new Group();
  stand.position.set(...at);
  // The front of a patch is −z of an object turned by its yaw.
  stand.rotation.y = yaw;
  props.group.add(stand);
  props.box([1.8, 0.04, 0.72], [0, TABLE - 0.02, 0], '#e9e4d8', stand);
  props.box(
    [1.82, TABLE - 0.1, 0.02],
    [0, TABLE / 2 + 0.04, -0.37],
    color,
    stand,
  );
  for (const x of [-0.91, 0.91])
    props.box(
      [0.02, TABLE - 0.1, 0.72],
      [x, TABLE / 2 + 0.04, 0],
      color,
      stand,
    );
  // Monitor towards the visitors, its foot, and a laptop towards the team.
  const dark = props.paint('#15171c', 0.5);
  props.box([0.94, 0.57, 0.03], [0.32, TABLE + 0.4, 0.02], dark, stand);
  props.box([0.06, 0.16, 0.06], [0.32, TABLE + 0.08, 0.04], dark, stand);
  props.box([0.3, 0.015, 0.2], [0.32, TABLE + 0.008, 0.03], dark, stand);
  const screen = props.picture(0.88, 0.51, 704, paint, {
    lit: true,
    parent: stand,
  });
  screen.mesh.position.set(0.32, TABLE + 0.4, 0.002);
  screen.mesh.rotation.y = Math.PI;
  props.box([0.36, 0.02, 0.25], [-0.5, TABLE + 0.01, 0.12], dark, stand);
  props.box([0.36, 0.24, 0.015], [-0.5, TABLE + 0.13, -0.01], dark, stand);
  // Things that are always on such a table.
  props.box([0.07, 0.09, 0.07], [-0.12, TABLE + 0.045, -0.2], '#c98b52', stand);
  props.box([0.2, 0.05, 0.14], [-0.72, TABLE + 0.025, -0.22], '#d8c9a4', stand);
  const board = props.picture(
    1.02,
    1.36,
    512,
    (g, w, h) =>
      drawPoster(g, w, h, poster.title, poster.line, poster.points, color),
    { parent: stand },
  );
  board.mesh.position.set(-0.55, 1.5, 1.68);
  board.mesh.rotation.y = Math.PI;
  props.box([1.1, 1.44, 0.03], [-0.55, 1.5, 1.7], '#5a4634', stand);
  for (const x of [-0.95, -0.15])
    props.box([0.04, 0.82, 0.04], [x, 0.41, 1.71], '#5a4634', stand);
  return screen;
}

/** The judges' words with the part's name put in. */
const named = (text: string, part: Part) =>
  text.replace('{part}', part.title).replace('{wrong}', part.wrong);

class Demo {
  readonly project;
  readonly parts: Part[];
  readonly broken = new Set<string>();
  readonly marks: Marks = {
    fixed: 0,
    opening: 0,
    live: 0,
    questions: 0,
    kind: 0,
  };
  readonly patches: Patch[];
  private readonly props: Props;
  private screen?: ReturnType<typeof table>;
  /** Seconds until the judges are here. */
  left: number;
  private helpAsked = false;

  constructor(
    private readonly s: Stage,
    private readonly data: FypData,
    mode: string,
  ) {
    this.project =
      data.projects.find((p) => p.id === mode) ?? data.projects[0]!;
    this.parts = PARTS[this.project.id];
    // Three of the four parts are broken; which one is not, nobody knows.
    for (const p of s.shuffle(this.parts).slice(0, 3)) this.broken.add(p.id);
    const row = freeRow(data.hall, 3, WIDTH, DEPTH);
    if (!row) throw new Error(`No room for three tables in ${data.hall}`);
    this.patches = row;
    this.props = new Props(s);
    this.left = data.seconds.table * 2 + 24;
    this.build();
    s.count = () => total(this.marks);
  }

  private build() {
    const { s, project, props, data } = this;
    const [first, last] = project.rivals.map((r) => {
      const [title, line] = r.split(': ');
      return {
        title: title!,
        line: line!,
        points: ['The problem', 'The idea', 'It nearly works'],
      };
    });
    const rival =
      (title: string, color: string) =>
      (g: CanvasRenderingContext2D, w: number, h: number) => {
        g.fillStyle = '#10182e';
        g.fillRect(0, 0, w, h);
        g.fillStyle = color;
        g.fillRect(0, h * 0.36, w, h * 0.3);
        g.fillStyle = '#fff';
        g.font = `700 ${h * 0.14}px Bahnschrift, sans-serif`;
        g.textAlign = 'center';
        g.fillText(title, w / 2, h * 0.56, w * 0.9);
      };
    table(
      s,
      props,
      this.patches[FIRST]!,
      COLORS[0]!,
      first!,
      rival(first!.title, COLORS[0]!),
    );
    table(
      s,
      props,
      this.patches[LAST]!,
      COLORS[2]!,
      last!,
      rival(last!.title, COLORS[2]!),
    );
    this.screen = table(
      s,
      props,
      this.patches[MINE]!,
      COLORS[1]!,
      { title: project.title, line: project.line, points: project.poster },
      (g, w, h) =>
        drawDemo(g, w, h, project.id, project.title, this.broken, s.clock),
    );
    const screen = this.screen;
    if (screen) {
      let since = 0;
      s.each((dt) => {
        since += dt;
        if (since < 0.15) return;
        since = 0;
        screen.redraw();
      });
    }
    // Two people behind each table.
    const behind = (patch: Patch, ids: readonly { id: string }[]) =>
      ids.forEach(({ id }, i) => {
        s.cast
          .get(id)!
          .put(beside(patch.at, patch.yaw, i ? 1.0 : 0.25, -1.0), patch.yaw);
      });
    for (const p of [
      ...data.people.team,
      ...data.people.rivals,
      ...data.people.judges,
    ])
      s.cast.add(p);
    behind(this.patches[FIRST]!, data.people.rivals.slice(0, 2));
    behind(this.patches[LAST]!, data.people.rivals.slice(2));
    behind(this.patches[MINE]!, data.people.team);
    this.judgesAt(FIRST, true);
  }

  /** Where the three judges stand in front of a table. */
  private judgesAt(table: number, now = false) {
    const { at, yaw } = this.patches[table]!;
    const own = table === MINE;
    this.data.people.judges.forEach((j, i) => {
      const actor = this.s.cast.get(j.id)!;
      const to = beside(at, yaw, (i - 1) * 0.8, own ? 1.75 : 1.45);
      const face = beside(at, yaw, (i - 1) * 0.3, 0);
      if (now) actor.put(to, yawTo(to, face));
      else {
        // Behind the player's back, not through the middle of the view.
        const mine = this.patches[MINE]!;
        const round = own ? [] : [beside(mine.at, yaw, 0, 3.1 + i * 0.3)];
        actor.walk(...round, beside(to, yaw, 0, 0.5 + i * 0.1), to);
      }
      actor.face = face;
      actor.pace = 1.2 + i * 0.06;
    });
  }

  private get myPlace(): Vec3 {
    const { at, yaw } = this.patches[MINE]!;
    return beside(at, yaw, -0.45, 1.25);
  }

  private notes(where: string) {
    const min = Math.max(0, Math.ceil(this.left));
    this.s.notes = {
      title: `Judges: ${where}`,
      lines: [
        {
          text: `${this.marks.fixed} of 3 faults fixed`,
          done: this.broken.size === 0,
        },
        ...(min > 0 ? [{ text: `Your turn in ${min} s` }] : []),
      ],
    };
  }

  /** The demo on the screen: name the broken part, then the faulty line. */
  private *test(): Step {
    const { s, data } = this;
    s.still = true;
    const picture = this.screen?.canvas;
    const shown = picture ? { picture } : {};
    let text = 'The demo is running. Which part does something strange?';
    while (this.left > 0 && this.broken.size) {
      s.panel({
        speaker: `${this.project.title} is running`,
        text,
        options: [
          ...this.parts.map((p) => p.title),
          'Step back from the screen',
        ],
        ...shown,
      });
      const i = yield* this.key(this.parts.length + 1);
      if (i < 0 || i === this.parts.length) break;
      const part = this.parts[i]!;
      if (!this.broken.has(part.id)) {
        s.sound('ui-error', 0.5);
        this.left -= data.seconds.wrong;
        text = `${s.pick(data.quips.healthy)} (−${data.seconds.wrong} s)`;
        continue;
      }
      const { lines, fault } = shuffledCode(part, s.random);
      let hint = part.wrong;
      while (this.left > 0) {
        s.panel({
          speaker: part.title,
          text: `${hint} Which line is wrong?`,
          options: lines,
          mono: true,
          ...shown,
        });
        const line = yield* this.key(lines.length);
        if (line < 0) break;
        if (line === fault) {
          this.broken.delete(part.id);
          this.marks.fixed += 1;
          s.sound('ui-confirm', 0.7);
          if (!this.helpAsked && this.broken.size) {
            this.helpAsked = true;
            s.still = false;
            yield* this.neighbour();
            s.still = true;
          }
          text = `${s.pick(data.quips.fixed)} The line now says: ${part.fixed.replace(/\s*\/\/.*/, '')}`;
          break;
        }
        s.sound('ui-error', 0.5);
        this.left -= data.seconds.wrong;
        hint = `${s.pick(data.quips.line)} (−${data.seconds.wrong} s) ${part.wrong}`;
      }
    }
    s.closePanel();
    s.still = false;
    if (!this.broken.size) s.toast(s.pick(data.quips.ready));
    else if (this.left <= 0) s.toast(data.coming);
  }

  /** A number key, or −1 when the judges come first. */
  private *key(count: number): Step<number> {
    for (let guard = 0.2; this.left > 0;) {
      guard -= yield;
      const k = this.s.key(count);
      if (k >= 0 && guard <= 0) return k;
    }
    return -1;
  }

  *play(): Script {
    const { s, data, project } = this;
    s.kicker = data.hallLabel;
    // A weekday morning, whatever hour it was.
    yield* s.chapter('Demo day', data.intro.card, () => s.at(3, 10 * 60 + 5));
    const start = spotOf({ space: data.hall, label: data.hallLabel });
    const mine = this.myPlace;
    yield* s.go(
      { position: mine, label: data.hallLabel },
      'Find your table in Block D',
      {
        near: 2.4,
        there: () => s.distance(start.position) < 2,
      },
    );
    yield* s.go({ position: mine, label: '' }, 'Go to your table', {
      near: 1.8,
    });
    yield* s.say('Zoya', data.intro.arrive);
    yield* s.say('Hamza', data.intro.worry);
    yield* s.say('Zoya', data.intro.plan);

    // The judges' round runs by itself while the player works.
    let table = FIRST;
    const heard = [false, false];
    const half = data.seconds.table + 12;
    const full = this.left;
    const stop = s.each((dt) => {
      this.left -= dt;
      const gone = full - this.left;
      if (table === FIRST && gone > half) {
        table = LAST;
        this.judgesAt(LAST);
      }
      const n = table === FIRST ? 0 : 1;
      if (!heard[n] && gone > (n ? half + 16 : 12)) {
        heard[n] = true;
        s.toast(s.pick(data.overheard[n]!));
      }
      this.notes(table === FIRST ? 'at the first table' : 'at the last table');
    });
    s.goal = 'Test your demo before the judges come';
    s.mark(mine);
    while (this.left > 0 && this.broken.size) {
      const near = s.distance(mine) < 2.2;
      s.mark(near ? undefined : mine);
      if (near) {
        s.prompt('E', 'Test the demo');
        if (s.ctx.input.consume('interact')) {
          yield* this.test();
          continue;
        }
      }
      yield;
    }
    // Ready before time: the judges need not take all of it.
    this.left = Math.min(this.left, 7);
    s.goal = 'Stand by your table';
    s.mark(mine);
    while (this.left > 0) yield;
    stop();
    this.notes('at your table');
    s.toast(data.coming);
    this.judgesAt(MINE);
    yield* s.wait(2.5);
    yield* s.go(
      {
        position: beside(mine, this.patches[MINE]!.yaw, -1.1, -0.35),
        label: '',
      },
      'Stand beside your table',
      { near: 1.6 },
    );
    yield* this.present();
    const points = total(this.marks);
    yield* s.chapter('The judges talk', data.endings.wait);
    s.sound('applause', 0.9);
    const tier = data.endings.tiers.find((t) => points >= t.from)!;
    yield* s.chapter(
      tier.title,
      this.marks.kind ? `${tier.text} ${data.endings.kind}` : tier.text,
    );
    yield* s.say(...split(s.pick(data.endings.friends)));
    return {
      summary: `${project.title}: ${tier.summary} (${this.marks.fixed} of 3 faults fixed)`,
      score: { points, fixed: this.marks.fixed },
    };
  }

  private *neighbour(): Step {
    const { s, data } = this;
    const n = data.neighbour;
    const who = s.cast.get(n.who)!;
    const i = yield* s.ask(who, n.text, n.options);
    if (i === 1) {
      yield* s.say(who, n.no);
      return;
    }
    this.marks.kind = 1;
    this.left -= 8;
    const part = this.parts.find((p) => this.broken.has(p.id));
    if (part) yield* s.say(who, named(n.yes, part));
  }

  private *present(): Step {
    const { s, data, project, marks } = this;
    const judges = data.people.judges.map((j) => s.cast.get(j.id)!);
    s.goal = 'Present your project';
    const answer = function* (
      judge: (typeof judges)[number],
      text: string,
      options: readonly { text: string; score: number; reply: string }[],
      extra = {},
    ): Step<number> {
      const mixed = s.shuffle(options);
      const i = yield* s.ask(
        judge,
        text,
        mixed.map((o) => o.text),
        extra,
      );
      const o = mixed[i]!;
      yield* s.say(judge, o.reply);
      return o.score;
    };
    marks.opening = yield* answer(
      judges[2]!,
      `Good morning! "${project.title}". Tell me in one sentence what this is.`,
      project.openings,
    );
    // They ask for one part that was a trouble and one that was not, if there is any.
    const asked = s
      .shuffle(this.parts)
      .sort(
        (a, b) => Number(this.broken.has(b.id)) - Number(this.broken.has(a.id)),
      );
    const picture = this.screen?.canvas;
    const shown = picture ? { picture } : {};
    for (const [k, part] of asked.slice(0, 2).entries()) {
      const judge = judges[k]!;
      const text = named(data.show.ask, part);
      if (this.broken.has(part.id)) {
        yield* s.ask(judge, text, ['Show it'], shown);
        marks.live += yield* answer(
          judge,
          named(data.show.broken, part),
          data.show.options,
          shown,
        );
      } else {
        yield* s.ask(judge, text, ['Show it'], shown);
        marks.live += 2;
        yield* s.say(judge, data.show.good[k % data.show.good.length]!);
      }
    }
    for (const [k, q] of s
      .shuffle(project.questions, 'questions')
      .slice(0, 3)
      .entries())
      marks.questions += yield* answer(judges[k]!, q.text, q.options);
    yield* s.say(
      judges[0]!,
      'Thank you. Drink some water now, all three of you.',
    );
  }
}

/** 'Zoya: "Text"' as speaker and text. */
const split = (line: string): [string, string] => {
  const at = line.indexOf(': ');
  return [line.slice(0, at), line.slice(at + 2).replace(/^"|"$/g, '')];
};

export const start: StoryStart = (ctx, mode): Session =>
  new StorySession(ctx, (s) => new Demo(s, fypData(), mode).play());
