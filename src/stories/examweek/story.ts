import { BookHunt } from '../../minigames/rounds-game';
import { npcFeet } from '../../state/npc-store';
import { readKept, writeKept } from '../../systems/keep';
import { clearOfMaghrib } from '../../systems/prayer-times';
import { parseTime } from '../../systems/time';
import { fixturesAt, spotOf } from '../kit/places';
import type { Spot } from '../kit/places';
import { StorySession } from '../kit/stage';
import type { Script, Stage, Step } from '../kit/stage';
import type { Vec3 } from '../../minigames/types';
import type { StoryStart } from '../defs';
import { examData } from './data';
import type { ExamData } from './data';
import {
  average,
  crossedOut,
  ending,
  give,
  live,
  newWeek,
  paperAfter,
  QUESTIONS,
  secondsPerQuestion,
  sit,
  weekSchema,
} from './rules';
import type { Effect, Week } from './rules';

// Exam week: seven choices at real places and three papers. The week is kept in
// the browser after every step, so it goes on where the player stopped.

export const KEEP = 'examweek';
type Option = ExamData['slots'][number]['options'][number];

const WORDS: Record<'energy' | 'calm' | 'friends' | 'know', string[]> = {
  energy: ['asleep', 'heavy', 'so-so', 'awake', 'fresh'],
  calm: ['panic', 'nervous', 'all right', 'calm', 'very calm'],
  friends: ['missing you', 'waving', 'near', 'close', 'like family'],
  know: ['blank', 'a little', 'half', 'most', 'ready'],
};
const word = (kind: keyof typeof WORDS, value: number) =>
  WORDS[kind][Math.min(4, Math.floor(value / 20))]!;

/** "Energy ↑, calm ↓" for what has just happened. */
export function change(before: Week, after: Week): string {
  const out: string[] = [];
  for (const [key, name] of [
    ['energy', 'Energy'],
    ['calm', 'Calm'],
    ['friends', 'Friends'],
    ['know', 'Knowledge'],
  ] as const) {
    const d = after[key] - before[key];
    if (Math.abs(d) < 3) continue;
    const mark = d > 0 ? '↑' : '↓';
    out.push(`${name} ${Math.abs(d) > 20 ? mark + mark : mark}`);
  }
  return out.join('   ');
}

class ExamWeek {
  readonly week: Week;

  constructor(
    private readonly s: Stage,
    private readonly data: ExamData,
    mode: string,
  ) {
    this.week =
      mode === 'new' ? newWeek() : readKept(KEEP, weekSchema, newWeek());
    s.count = () => this.week.marks.reduce((sum, m) => sum + m, 0);
  }

  private meters() {
    const { week, s, data } = this;
    const bar = (label: string, kind: keyof typeof WORDS, value: number) => ({
      label,
      value: value / 100,
      word: word(kind, value),
    });
    s.meters = [
      bar('Energy', 'energy', week.energy),
      bar('Calm', 'calm', week.calm),
      bar('Friends', 'friends', week.friends),
    ];
    const next = data.subjects[week.marks.length];
    if (next)
      s.meters.push(
        bar('Notes', 'know', Math.min(100, (week.know / 60) * 100)),
      );
    s.notes = {
      title: 'Papers',
      lines: data.subjects.map((x, i) => ({
        text:
          week.marks[i] === undefined ? x.name : `${x.name}: ${week.marks[i]}`,
        done: week.marks[i] !== undefined,
      })),
    };
  }

  *play(): Script {
    const { s, data, week } = this;
    if (week.step === 0 && !week.chosen.length)
      yield* s.chapter(data.intro.title, data.intro.text);
    while (week.step < data.slots.length) {
      yield* this.slot(week.step);
      const paper = paperAfter(week.step);
      if (paper >= 0) yield* this.paper(paper);
      week.step += 1;
      writeKept(KEEP, week);
    }
    return yield* this.end();
  }

  private *slot(step: number): Step {
    const { s, data, week } = this;
    const slot = data.slots[step]!;
    yield* s.chapter(slot.when, slot.text, () => {
      s.cast.clear();
      s.at(slot.day, clearOfMaghrib(parseTime(slot.time)));
      this.meters();
    });
    s.kicker = slot.when;
    const i = yield* s.ask(
      'Your plan',
      slot.text,
      slot.options.map((o) => o.label),
    );
    const option = slot.options[i]!;
    const info = data.people.find((p) => p.id === option.with)!;
    const spot = spotOf(option.place);
    const friend = s.cast.add(info);
    if (spot.sit) friend.put(spot.position, spot.yaw, true);
    else {
      friend.put(spot.position, spot.yaw);
      friend.activity = 'phone';
    }
    yield* s.meet([info.id], `Go to ${option.place.label}`);
    s.goal = '';
    const before = { ...week };
    for (const line of option.lines) yield* s.say(friend, line);
    if (option.do === 'library') yield* this.books();
    const k = yield* s.ask(
      friend,
      option.ask.text,
      option.ask.options.map((o) => o.text),
    );
    const answer = option.ask.options[k]!;
    yield* s.say(friend, answer.reply);
    this.apply(option, answer.give);
    this.meters();
    s.toast(change(before, week));
    s.sound('ui-confirm', 0.5);
    yield* s.wait(2.2);
  }

  private apply(option: Option, extra: Effect) {
    live(this.week, option.id, option.do);
    give(this.week, extra);
  }

  /** The existing book hunt, two books long: each one is worth a page of notes. */
  private *books(): Step {
    const { s, week } = this;
    const shelves = fixturesAt({
      label: 'shelves',
      space: 'E-G-LIBRARY',
      kind: 'shelf',
    }).flatMap((f) => (f.code ? [f.code] : []));
    if (!s.drawn) return; // needs a player who can look at a shelf
    s.toast('Face a shelf and press E to search it');
    const { score } = yield* s.play(new BookHunt({ ...s.ctx, shelves }, 2, 80));
    give(week, { know: (score.found ?? 0) * 4 });
    s.toast(
      score.found
        ? `Books found: ${score.found}. Your notes grow.`
        : 'Not found this time. The notes will do.',
    );
  }

  private *paper(n: number): Step {
    const { s, data, week } = this;
    const subject = data.subjects[n]!;
    let seat: Spot | undefined;
    yield* s.chapter(
      `${subject.name}, 14:00`,
      data.exam.before[n]!,
      () => {
        s.cast.clear();
        s.at(data.slots[week.step]!.day, 14 * 60);
        s.put(spotOf(data.exam.place).position);
      },
      () => {
        seat = this.room();
      },
    );
    const stand = s.sit(seat!);
    s.kicker = subject.name;
    const slow = week.energy < 35;
    const cross = crossedOut(week);
    if (slow) yield* s.say('You', data.exam.tired);
    if (cross > 0)
      yield* s.say('You', data.exam.helped.replace('{n}', String(cross)));
    const questions = s
      .shuffle(subject.questions, `paper ${n}`)
      .slice(0, QUESTIONS);
    const each = secondsPerQuestion(week);
    let right = 0;
    for (const [i, q] of questions.entries()) {
      const wrong = s.shuffle([0, 1, 2, 3].filter((k) => k !== q.answer));
      s.panel({
        speaker: `Question ${i + 1} of ${QUESTIONS}`,
        text: q.text,
        options: q.options,
        ...(i < cross ? { struck: wrong.slice(0, 1) } : {}),
      });
      let left = each,
        guard = 0.3,
        k = -1;
      while (left > 0 && k < 0) {
        const dt = yield;
        left -= dt;
        guard -= dt;
        s.goal = `${Math.max(0, Math.ceil(left))} seconds for this question`;
        const hit = s.key(4);
        if (guard <= 0) k = hit;
      }
      const ok = k === q.answer;
      if (ok) right += 1;
      s.closePanel();
      s.sound(ok ? 'ui-confirm' : 'ui-back', 0.5);
      s.toast(
        ok
          ? 'That felt right.'
          : k < 0
            ? `Time. It was: ${q.options[q.answer]}`
            : `Hm. It was: ${q.options[q.answer]}`,
      );
      yield* s.wait(1.1);
    }
    s.goal = '';
    const m = sit(week, right);
    const { after } = data.exam;
    this.meters();
    s.sound('bell', 0.4);
    yield* s.say(
      'You',
      `${m >= 72 ? after.good : m >= 50 ? after.fair : after.poor} You had ${right} of ${QUESTIONS} here, and the long questions went the way you had prepared them. Mark: ${m}.`,
    );
    stand();
  }

  /** The exam room: the player's seat, the five friends and an invigilator. */
  private room(): Spot {
    const { s, data } = this;
    const { place } = data.exam;
    const seat = spotOf(place);
    // The friends in front, a chair apart, as in every exam.
    const [x, , z] = seat.position;
    const chairs = fixturesAt(place)
      .map((f) => {
        const dx = f.position[0] - x,
          dz = f.position[2] - z;
        const ahead = -Math.sin(seat.yaw) * dx - Math.cos(seat.yaw) * dz,
          right = Math.cos(seat.yaw) * dx - Math.sin(seat.yaw) * dz;
        return { f, ahead, far: ahead + Math.abs(right) };
      })
      .filter((c) => c.ahead > 0.6)
      .sort((c, d) => c.far - d.far);
    const taken: Vec3[] = [seat.position, ...npcFeet];
    for (const p of data.people) {
      const free = chairs.find(({ f }) =>
        taken.every(
          (t) => Math.hypot(t[0] - f.position[0], t[2] - f.position[2]) > 0.95,
        ),
      );
      const spot = free
        ? { position: [...free.f.position] as Vec3, yaw: free.f.yaw }
        : spotOf(place, taken);
      taken.push(spot.position);
      s.cast.add(p).put(spot.position, spot.yaw, true);
    }
    const [front] = fixturesAt({ ...place, kind: 'lectern' });
    if (front) {
      const guard = s.cast.add({
        id: 'invigilator',
        name: 'Invigilator',
        body: 'male',
        role: 'faculty',
      });
      const at = front.position,
        yaw = Math.atan2(
          -(seat.position[0] - at[0]),
          -(seat.position[2] - at[2]),
        );
      guard.put(at, yaw);
    }
    return seat;
  }

  private *end(): Script {
    const { s, data, week } = this;
    yield* s.chapter(
      'Free',
      data.results.text,
      () => {
        s.cast.clear();
        s.at(2, 16 * 60 + 15);
        s.put(spotOf(data.results.place).position);
      },
      () => {
        const taken: Vec3[] = [];
        for (const p of data.people) {
          const spot = spotOf(data.results.place, taken);
          taken.push(spot.position);
          s.cast.add(p).put(spot.position, spot.yaw, true).activity = 'talk';
        }
        s.put(taken[0]!, taken[1]);
        this.meters();
      },
    );
    s.kicker = 'After the last paper';
    yield* s.meet(
      data.people.map((p) => p.id),
      'Join your friends at the table',
    );
    s.goal = '';
    const e = data.endings.find((x) => x.id === ending(week))!;
    s.sound('applause', 0.6);
    yield* s.chapter(e.title, e.text);
    const marks = week.marks.join(', ');
    writeKept(KEEP, null); // the next week starts fresh
    return {
      summary: `${e.summary}. Marks: ${marks}`,
      score: { average: Math.round(average(week)), friends: week.friends },
    };
  }
}

export const start: StoryStart = (ctx, mode) =>
  new StorySession(ctx, (s) => new ExamWeek(s, examData(), mode).play());
