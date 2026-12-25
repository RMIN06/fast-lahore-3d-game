import type { StoryStart } from '../defs';
import type { Vec3 } from '../../minigames/types';
import { yawTo } from '../../minigames/kit';
import { AFTER_MAGHRIB, prayerTimes } from '../../systems/prayer-times';
import { parseTime } from '../../systems/time';
import { WEATHERS } from '../../systems/weather';
import { clearNear, groundAt, openPlace } from '../kit/ground';
import { film } from '../kit/photo';
import { fixturesAt, spotOf } from '../kit/places';
import { beside, paragraph, Props, SIGN, TEXT } from '../kit/props';
import { StorySession } from '../kit/stage';
import type { Script, Stage, Step } from '../kit/stage';
import { societyData } from './data';
import type { Society, SocietyData } from './data';
import { guestsOf, MOST_GUESTS, newWeek, pointsOf } from './rules';
import { boats, lamps, planes } from './show';

const MONDAY = 0,
  WEDNESDAY = 2,
  FRIDAY = 4;
// Only their looks come from these; the names are not shown.
const NAMES_M =
    'Fahad Kamil Owais Salman Junaid Waleed Arham Talha Moiz Shayan Rehan Yasir'.split(
      ' ',
    ),
  NAMES_F =
    'Komal Sidra Amna Rimsha Hafsa Tooba Iqra Anam Zainab Mahrukh Sehar Bisma'.split(
      ' ',
    );

class SocietyWeek {
  private readonly week = newWeek();
  private readonly society: Society;
  private readonly members: string[] = [];
  private readonly props: Props;

  constructor(
    private readonly s: Stage,
    private readonly data: SocietyData,
    mode: string,
  ) {
    this.society =
      data.societies.find((x) => x.id === mode) ?? data.societies[0]!;
    this.props = new Props(s);
    s.count = () => pointsOf(this.week);
  }

  private fill = (text: string) =>
    text
      .replaceAll('{society}', this.society.title)
      .replaceAll('{why}', this.society.why)
      .replaceAll('{pitch}', this.society.pitch);

  private notes(extra: string[] = []) {
    this.s.notes = {
      title: this.society.title,
      lines: [
        { text: `Members: ${this.members.length}` },
        ...extra.map((text) => ({ text })),
      ],
    };
  }

  *play(): Script {
    yield* this.monday();
    yield* this.wednesday();
    yield* this.friday();
    const { data, week, s } = this;
    const e = data.endings.find((x) => pointsOf(week) >= x.from)!;
    const n = String(guestsOf(week));
    yield* s.chapter(e.title, e.text);
    return {
      summary: this.fill(e.summary).replace('{n}', n),
      score: { guests: guestsOf(week), members: week.members },
    };
  }

  // ---- Monday: members ----

  private *monday(): Step {
    const { s, data, society } = this;
    const lawn = spotOf({
      label: 'the lawn',
      area: 'lawns-central',
    }).position;
    const at = openPlace(lawn, 1.8) ?? lawn;
    const yaw = 0.4;
    yield* s.chapter(society.title, data.intro, () => {
      s.at(MONDAY, 13 * 60 + 5, WEATHERS.fair);
      this.stall(at, yaw);
      s.cast.add(data.helper).put(beside(at, yaw, -0.45, -0.85), yaw);
      const taken: Vec3[] = [at, beside(at, yaw, 0, 2)];
      data.students.forEach(({ id, name, body, about }, i) => {
        // Around the table, some near and some farther off.
        const a = (i / data.students.length) * 2 * Math.PI;
        const far = 5 + (i % 3) * 3.4;
        const wish: Vec3 = [
          at[0] + Math.cos(a) * far,
          at[1],
          at[2] + Math.sin(a) * far,
        ];
        const spot =
          clearNear(wish, { to: 7, avoid: taken, apart: 1.6, open: false }) ??
          wish;
        taken.push(spot);
        const p = s.cast
          .add({ id, name, body, ...(about ? { about } : {}) })
          .put(spot, i * 1.3);
        p.activity = i % 2 ? 'phone' : 'none';
      });
      s.put(beside(at, yaw, 0.4, 2.2), at);
    });
    s.kicker = 'Monday';
    this.notes();
    for (const line of data.start)
      yield* s.say(data.helper.name, this.fill(line));
    const left = data.students.map((x) => x.id);
    for (let talks = data.talks; talks > 0; talks -= 1) {
      this.notes([`Time for ${talks} more ${talks === 1 ? 'talk' : 'talks'}`]);
      const who = yield* s.meet(left, 'Win members: listen, then talk');
      s.goal = '';
      left.splice(left.indexOf(who.info.id), 1);
      const student = data.students.find((x) => x.id === who.info.id)!;
      yield* s.say(who, student.hello);
      const pitches = s.shuffle(student.pitches);
      const i = yield* s.ask(
        who,
        'What do you say?',
        pitches.map((p) => this.fill(p.text)),
      );
      const pitch = pitches[i]!;
      yield* s.say(who, pitch.reply);
      if (pitch.joins) {
        this.members.push(student.id);
        this.week.members += 1;
        s.sound('ui-confirm', 0.7);
        s.toast(`${student.name} is a member now.`);
        who.remark('Member!', 4);
      } else {
        s.sound('ui-back', 0.5);
        s.toast('Not this time. Listen for what they really want.');
      }
    }
    this.notes();
    yield* s.wait(1.2);
  }

  private stall(at: Vec3, yaw: number) {
    const { s, props, society } = this;
    props.solid([1.6, 0.8, 0.7], [at[0], at[1] + 0.4, at[2]], yaw);
    if (!s.drawn) return;
    const place = (right: number, ahead: number, up: number) =>
      beside(at, yaw, right, ahead, up);
    const add = (
      size: Vec3,
      right: number,
      ahead: number,
      up: number,
      color: string,
    ) => {
      props.box(size, place(right, ahead, up), color).rotation.y = yaw;
    };
    add([1.6, 0.04, 0.7], 0, 0, 0.74, '#e9e4d8');
    add([1.62, 0.66, 0.02], 0, 0.35, 0.38, society.color);
    add([0.24, 0.12, 0.16], 0.5, 0, 0.82, '#5a6b4a');
    add([0.3, 0.02, 0.21], -0.3, 0.08, 0.77, '#ffffff');
    for (const x of [-0.82, 0.82])
      add([0.04, 2.1, 0.04], x, -0.2, 1.05, '#5a4634');
    const banner = props.picture(1.62, 0.5, 820, (g, w, h) => {
      g.fillStyle = society.color;
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `700 ${h * 0.31}px ${SIGN}`;
      g.fillText(society.title, w / 2, h * 0.38, w * 0.92);
      g.font = `500 ${h * 0.18}px ${TEXT}`;
      g.fillText(society.motto, w / 2, h * 0.75, w * 0.9);
    });
    banner.mesh.position.set(...place(0, -0.17, 1.85));
    banner.mesh.rotation.y = yaw + Math.PI;
  }

  // ---- Wednesday: signs, money, a key ----

  private *wednesday(): Step {
    const { s, data, week, society } = this;
    const { posters, money, permission } = data.wednesday;
    yield* s.chapter(
      data.wednesday.title,
      data.wednesday.text.replace(
        '{n} members',
        this.members.length === 1
          ? 'One member'
          : `${this.members.length} members`,
      ),
      () => {
        s.at(WEDNESDAY, 10 * 60 + 40, WEATHERS.fair);
        s.cast.clear();
        s.cast.add(data.helper);
        s.cast.gather(data.helper.id, s.feet, 1.5);
      },
    );
    s.kicker = 'Wednesday';
    this.notes();
    const helper = s.cast.get(data.helper.id)!;
    yield* s.say(helper, posters.text);
    for (const [i, ref] of posters.places.entries()) {
      const near = spotOf(ref).position;
      const at =
        clearNear(near, { from: 1, to: 8, radius: 0.6, open: false }) ?? near;
      yield* s.go(
        { position: at, label: ref.label },
        `${posters.goal}: ${ref.label} (${i} of ${posters.places.length})`,
        { near: 2 },
      );
      s.mark(at);
      while (!s.ctx.input.consume('interact')) {
        s.prompt('E', 'Put the sign here');
        yield;
        if (s.distance(at) > 5)
          yield* s.go({ position: at, label: '' }, `Go back to ${ref.label}`, {
            near: 2,
          });
      }
      s.mark(undefined);
      this.sign(at, yawTo(at, s.feet));
      s.sound('piece-place', 0.9, at);
      week.signs += 1;
    }
    s.goal = '';
    yield* s.dark(() => s.cast.gather(helper.info.id, s.feet, 1.5));
    const wares = [...money.options];
    let text = money.text;
    for (let k = 0; k < 2; k += 1) {
      const i = yield* s.ask(
        helper,
        text,
        wares.map((o) => o.text),
      );
      const [o] = wares.splice(i, 1);
      week.guests += o!.guests;
      week.cheer += o!.cheer;
      text = o!.reply + (k === 0 ? ' And the second thing?' : '');
    }
    yield* s.say(helper, text);
    yield* s.dark(() => {
      s.cast.remove(helper.info.id);
      s.cast.add(permission.who);
      s.cast.gather(permission.who.id, s.feet, 1.5);
    });
    const who = s.cast.get(permission.who.id)!;
    const options = s.shuffle(permission.options);
    const i = yield* s.ask(
      who,
      `${society.title}? ${permission.text}`,
      options.map((o) => o.text),
    );
    week.permission = options[i]!.score;
    yield* s.say(who, options[i]!.reply);
  }

  private sign(at: Vec3, yaw: number) {
    const { s, props, society } = this;
    props.solid([0.7, 1.1, 0.5], [at[0], at[1] + 0.55, at[2]], yaw);
    if (!s.drawn) return;
    for (const side of [1, -1]) {
      const board = props.picture(0.66, 0.98, 420, (g, w, h) => {
        g.fillStyle = '#fbf7ec';
        g.fillRect(0, 0, w, h);
        g.fillStyle = society.color;
        g.fillRect(0, 0, w, h * 0.42);
        g.fillStyle = '#fff';
        g.font = `700 ${h * 0.085}px ${SIGN}`;
        paragraph(g, society.title, w * 0.08, h * 0.14, w * 0.84, h * 0.095);
        g.fillStyle = '#20264a';
        g.font = `700 ${h * 0.07}px ${SIGN}`;
        const y = paragraph(
          g,
          society.event.title,
          w * 0.08,
          h * 0.54,
          w * 0.84,
          h * 0.08,
        );
        g.font = `500 ${h * 0.052}px ${TEXT}`;
        paragraph(
          g,
          `Friday${society.time === 'after-maghrib' ? ' after Maghrib' : ''}, ${society.place.label}. Come as you are.`,
          w * 0.08,
          y + h * 0.02,
          w * 0.84,
          h * 0.065,
        );
      });
      board.mesh.position.set(...beside(at, yaw, 0, 0.13 * side, 0.55));
      board.mesh.rotation.set(-0.2, yaw + (side > 0 ? Math.PI : 0), 0, 'YXZ');
      const back = props.box(
        [0.7, 1.04, 0.015],
        beside(at, yaw, 0, 0.115 * side, 0.545),
        '#5a4634',
      );
      back.rotation.set(-0.2, yaw + (side > 0 ? Math.PI : 0), 0, 'YXZ');
    }
  }

  // ---- Friday: the event ----

  private *friday(): Step {
    const { s, data, week, society } = this;
    const { event } = society;
    const n = Math.min(MOST_GUESTS, guestsOf(week));
    let scene!: ReturnType<SocietyWeek['scene']>;
    yield* s.chapter(data.friday.title, data.friday.text, () => {
      s.cast.clear();
      s.at(
        FRIDAY,
        society.time === 'after-maghrib'
          ? // This Friday is up to three days from today, and Maghrib moves by
            // up to a minute a day: never begin inside the time of prayer.
            prayerTimes().maghrib + AFTER_MAGHRIB + 4
          : parseTime(society.time),
        WEATHERS[society.weather],
      );
      scene = this.scene(n);
      s.put(scene.mine, scene.look);
    });
    s.kicker = event.title;
    this.notes([`${n} guests`]);
    for (const line of data.friday.door)
      yield* s.say(data.helper.name, line.replaceAll('{n}', String(n)));
    yield* s.chapter(event.title, event.text);
    for (const m of event.moments) {
      const options = s.shuffle(m.options);
      const i = yield* s.ask(
        event.title,
        m.text,
        options.map((o) => o.text),
      );
      week.moments += options[i]!.score;
      yield* s.say(data.helper.name, options[i]!.reply);
      if (options[i]!.score === 2) this.cheer(3);
    }
    s.still = true;
    const back = film(s, scene.eye, scene.look, 52);
    yield* s.wait(0.6);
    scene.begin();
    this.cheer(5);
    s.sound('applause', 0.5);
    s.toast(event.result);
    yield* s.wait(8.5);
    s.sound('applause', 1);
    yield* s.wait(1.2);
    back();
    s.still = false;
  }

  private cheer(count: number) {
    const { s } = this;
    const words = [
      'Yes!',
      'Haha!',
      'Again!',
      'Wah!',
      'Did you see that?',
      'Bravo!',
      'Ohhh…',
    ];
    const people = s.shuffle(
      s.cast.actors.filter((a) => a.info.id !== this.data.helper.id),
    );
    people.slice(0, count).forEach((a, i) => {
      a.remark(s.shuffle(words)[i % words.length]!, 3 + i * 0.4);
      a.activity = 'talk';
    });
  }

  /** The place of the event with its guests, who are the members and friends. */
  private scene(n: number) {
    const { s, data, society } = this;
    const guests = Array.from({ length: n }, (_, i) => {
      const student = data.students.find((x) => x.id === this.members[i]);
      if (student) {
        const { id, name, body } = student;
        return s.cast.add({ id, name, body });
      }
      const female = i % 2 === 0;
      const list = female ? NAMES_F : NAMES_M;
      const name = list[Math.floor(i / 2) % list.length]!;
      const guest = s.cast.add({
        id: `guest:${i}`,
        name,
        body: female ? 'female' : 'male',
      });
      guest.nameless = true;
      return guest;
    });
    const helper = s.cast.add(data.helper);

    if (society.show === 'planes') {
      // Before the middle of the first row; the camera looks over the tables.
      const all = fixturesAt({ ...society.place, kind: 'seat' });
      const { yaw } = all[0]!;
      const row = all.map((f) => {
        const [x, , z] = f.position;
        return {
          f,
          ahead: -Math.sin(yaw) * x - Math.cos(yaw) * z,
          right: Math.cos(yaw) * x - Math.sin(yaw) * z,
        };
      });
      const first = Math.max(...row.map((r) => r.ahead));
      const rights = row.map((r) => r.right);
      const centre = (Math.min(...rights) + Math.max(...rights)) / 2;
      const spot = (right: number, ahead: number, up = 0): Vec3 => [
        Math.cos(yaw) * (centre + right) - Math.sin(yaw) * (first + ahead),
        all[0]!.position[1] + up,
        -Math.sin(yaw) * (centre + right) - Math.cos(yaw) * (first + ahead),
      ];
      const mine = spot(0, 0.8);
      const seats = row
        .map((r) => ({
          ...r,
          far: (first - r.ahead) * 1.5 + Math.abs(r.right - centre),
        }))
        .sort((x, y) => x.far - y.far)
        // Every second seat: a hall fills loosely.
        .filter((_, i) => i % 2 === 0);
      guests.forEach((g, i) => {
        const { f } = seats[i]!;
        g.put([...f.position], f.yaw, true);
      });
      const crowd = guests.map((g) => g.position);
      const middle: Vec3 = [
        crowd.reduce((a, p) => a + p[0], 0) / crowd.length,
        mine[1] + 1.4,
        crowd.reduce((a, p) => a + p[2], 0) / crowd.length,
      ];
      const side = spot(1.1, 0.8);
      helper.put(side, yawTo(side, middle));
      const eye = spot(-3.4, 2.7, 2.35);
      return {
        mine,
        look: middle,
        eye,
        begin: () => planes(s, crowd, spot(1.6, 2)),
      };
    }

    const wish = spotOf(society.place).position;
    const at = openPlace(wish, 5) ?? openPlace(wish, 3.5) ?? wish;
    const yaw = yawTo(
      at,
      wish[0] === at[0] && wish[2] === at[2] ? [at[0], 0, at[2] - 1] : wish,
    );
    // Guests in two half rings; the open side is for the player and the camera.
    guests.forEach((g, i) => {
      const row = i % 2;
      const inRow = Math.ceil((n - row) / 2);
      const k = Math.floor(i / 2);
      const a = yaw + ((k + 0.5) / inRow - 0.5) * Math.PI * 1.15;
      const r = 3.3 + row * 0.95;
      const x = at[0] - Math.sin(a) * r,
        z = at[2] - Math.cos(a) * r;
      const p: Vec3 = [x, groundAt(x, z, at[1]), z];
      g.put(p, yawTo(p, at));
      g.face = at;
    });
    const mine = beside(at, yaw, 0.4, -3);
    const by = beside(at, yaw, -1, -3);
    helper.put(by, yawTo(by, at));
    const eye = beside(at, yaw, 1.5, -4.7, 2.2);
    const look: Vec3 = [at[0], at[1] + 0.5, at[2]];
    if (society.show === 'lamps') {
      const { light } = lamps(s, at, 22);
      this.lines(at, yaw);
      return { mine, look, eye, begin: light };
    }
    const race = boats(s, at, yaw, 11);
    return { mine, look, eye, begin: race.start };
  }

  /** The board of first lines, in the middle of the lamps. */
  private lines(at: Vec3, yaw: number) {
    const { s, props, society } = this;
    if (!s.drawn) return;
    const board = props.picture(1.3, 0.95, 640, (g, w, h) => {
      g.fillStyle = '#26302c';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#f3e9cf';
      g.font = `600 ${h * 0.085}px ${SIGN}`;
      g.fillText(society.event.title, w * 0.07, h * 0.14);
      g.font = `400 ${h * 0.072}px ${TEXT}`;
      let y = h * 0.28;
      for (const line of [
        'The bus left, and with it…',
        'My grandmother’s radio knew one story…',
        'I had a plan, and then it rained…',
        'Somebody has kept my seat…',
      ])
        y = paragraph(g, line, w * 0.07, y, w * 0.86, h * 0.085) + h * 0.045;
    });
    board.mesh.position.set(...beside(at, yaw, 0, 0.02, 1.25));
    board.mesh.rotation.y = yaw;
    props.box(
      [1.38, 1.03, 0.03],
      beside(at, yaw, 0, 0.045, 1.25),
      '#6b4a2f',
    ).rotation.y = yaw;
    for (const x of [-0.55, 0.55])
      props.box(
        [0.05, 0.78, 0.05],
        beside(at, yaw, x, 0.05, 0.39),
        '#6b4a2f',
      ).rotation.y = yaw;
  }
}

export const start: StoryStart = (ctx, mode) =>
  new StorySession(ctx, (s) => new SocietyWeek(s, societyData(), mode).play());
