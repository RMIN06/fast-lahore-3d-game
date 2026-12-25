import { hash, rng } from '../../systems/npc';
import { parseTime } from '../../systems/time';
import { clearNear } from '../kit/ground';
import { spotOf } from '../kit/places';
import { StorySession } from '../kit/stage';
import type { Script, Stage, Step } from '../kit/stage';
import type { StoryStart } from '../defs';
import { DETAILS, differences, newChain } from './chain';
import type { Chain, Teller } from './chain';
import { rumoursData } from './data';
import type { Rumour, RumoursData } from './data';

/** Days since a fixed one, by the calendar in Lahore. */
export const dayNumber = (now: number): number =>
  Math.floor((now + 5 * 3_600_000) / 86_400_000);

/** The rumour of a day: each one comes round before any comes twice. */
export const rumourOf = (data: RumoursData, day: number): Rumour =>
  data.rumours[
    (((day * 5) % data.rumours.length) + data.rumours.length) %
      data.rumours.length
  ]!;

const fill = (text: string, words: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (all, key: string) => String(words[key] ?? all));

const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** The story as one person tells it. */
export const telling = (r: Rumour, t: Pick<Teller, 'version'>): string => {
  const [who, what, where, when] = DETAILS.map(
    (d, i) => r[d][t.version[i]!]!.say,
  );
  return `${capital(who!)} ${what} ${where}, ${when}!`;
};

class Hunt {
  private readonly chain: Chain;
  private readonly heard: string[] = [];
  private readonly known = new Set<string>();

  constructor(
    private readonly s: Stage,
    private readonly data: RumoursData,
    private readonly rumour: Rumour,
    seed: string,
  ) {
    this.chain = newChain(
      data.people.map((p) => p.id),
      rng(hash(seed)),
    );
    s.count = () => this.heard.length;
  }

  private person = (id: string) => this.data.people.find((p) => p.id === id)!;
  private name = (id: string) => this.person(id).name;
  private teller = (id: string) => this.chain.tellers.find((t) => t.id === id)!;

  private notebook() {
    const { heard, rumour, s } = this;
    s.table = {
      title: 'Notebook',
      head: ['Said by', 'Who', 'What', 'Where', 'When', 'Heard from'],
      rows: heard.map((id) => {
        const t = this.teller(id);
        return [
          this.name(id),
          ...DETAILS.map((d, i) => rumour[d][t.version[i]!]!.short),
          this.name(t.source),
        ];
      }),
    };
  }

  *play(): Script {
    const { s, data, rumour, chain } = this;
    yield* s.chapter(
      rumour.title,
      data.texts.intro,
      () => s.at(data.scene.day, parseTime(data.scene.time)),
      () => this.people(),
    );
    s.kicker = rumour.title;
    const first = s.cast.get(chain.first)!;
    yield* s.meet([chain.first], `${this.name(chain.first)} waves at you`);
    s.goal = '';
    yield* this.listen(chain.first);
    yield* s.say(first, data.texts.rule);
    yield* s.say(first, data.texts.goal);
    s.goal = 'Find out who began it';
    this.notebook();

    let tries = 0,
      wrong = '';
    for (;;) {
      const open = [...this.known].filter((id) => !this.heard.includes(id));
      const ready = this.heard.length >= 3;
      const options = [
        ...open.map((id) => `${this.name(id)}: ${this.person(id).about ?? ''}`),
        ...(ready ? [data.texts.known] : []),
      ];
      const i = yield* s.ask(
        'Your notebook',
        `${data.texts.next} (${this.heard.length} of ${data.people.length} asked)`,
        options,
      );
      if (i < open.length) {
        const id = open[i]!;
        yield* s.meet(
          [id],
          `Find ${this.name(id)}: ${this.person(id).place.label}`,
        );
        s.goal = '';
        yield* this.listen(id);
        s.goal = 'Find out who began it';
        continue;
      }
      const k = yield* s.ask('Your notebook', data.texts.accuse, [
        ...this.heard.map(this.name),
        data.texts.back,
      ]);
      const id = this.heard[k];
      if (!id) continue;
      yield* s.meet(
        [id],
        `Talk to ${this.name(id)}: ${this.person(id).place.label}`,
      );
      tries += 1;
      const source = this.name(this.teller(id).source);
      const apart = differences(
        this.teller(id).version,
        this.teller(this.teller(id).source).version,
      );
      if (id === chain.origin) {
        yield* s.say(
          'You',
          fill(data.texts.confront, {
            source,
            count: ['no', 'one', 'two', 'three', 'four'][apart]!,
          }),
        );
        const who = s.cast.get(id)!;
        yield* s.say(who, data.texts.caught);
        yield* s.say(who, rumour.truth);
        s.sound('applause', 0.6);
        return yield* this.end(tries === 1 ? 'sharp' : 'good', wrong, tries);
      }
      yield* s.say('You', fill(data.texts.same, { source }));
      yield* s.say(s.cast.get(id)!, fill(data.texts.innocent, { source }));
      s.sound('ui-error', 0.5);
      wrong = this.name(id);
      if (tries === 2) {
        const text = fill(data.texts.missed, { name: this.name(chain.origin) });
        yield* s.chapter('Evening', text);
        yield* s.say(this.name(chain.origin), rumour.truth);
        return yield* this.end('missed', wrong, tries);
      }
      s.toast('One more try. Compare each story with the one it came from.');
    }
  }

  private *end(
    id: 'sharp' | 'good' | 'missed',
    wrong: string,
    tries: number,
  ): Script {
    const { data, rumour, s } = this;
    const e = data.endings.find((x) => x.id === id)!;
    s.table = undefined;
    yield* s.chapter(e.title, `${fill(e.text, { wrong })} ${rumour.moral}`);
    return {
      summary: `${rumour.title}: ${e.summary}, ${this.heard.length} people asked`,
      score: {
        found: id === 'missed' ? 0 : 1,
        tries,
        asked: this.heard.length,
      },
    };
  }

  /** Everybody at a place of their own; the first one near the player. */
  private people() {
    const { s, data, chain } = this;
    for (const { place, id, name, body, about } of data.people) {
      const info = { id, name, body, ...(about ? { about } : {}) };
      const a = s.cast.add(info);
      if (info.id === chain.first) {
        s.cast.gather(info.id, s.feet, 3);
        continue;
      }
      const spot = spotOf(
        place,
        s.cast.actors.map((x) => x.position),
      );
      if (spot.sit) a.put(spot.position, spot.yaw, true);
      else
        a.put(clearNear(spot.position, { to: 6 }) ?? spot.position, spot.yaw);
    }
  }

  private *listen(id: string): Step {
    const { s, data, rumour } = this;
    const { texts } = data;
    const t = this.teller(id);
    const who = s.cast.get(id)!;
    const n = this.heard.length;
    yield* s.say(
      who,
      `${s.pick(this.person(id).openers)} ${telling(rumour, t)}`,
    );
    yield* s.say(who, rumour.after[n % rumour.after.length]!);
    const names = t.told.map(this.name).join(' and ');
    yield* s.say(
      who,
      `${fill(s.pick(texts.source), { name: this.name(t.source) })} ${
        names ? fill(s.pick(texts.told), { names }) : s.pick(texts.toldNobody)
      }`,
    );
    this.heard.push(id);
    this.known.add(id).add(t.source);
    t.told.forEach((x) => this.known.add(x));
    this.notebook();
    s.sound('piece-place', 0.3);
  }
}

export const start: StoryStart = (ctx, mode) => {
  const data = rumoursData();
  const day = dayNumber(Date.now());
  const today = rumourOf(data, day);
  const old = data.rumours.filter((r) => r !== today);
  const rumour =
    mode === 'old' ? old[Math.floor(ctx.random() * old.length)]! : today;
  const seed = mode === 'old' ? `old:${ctx.random()}` : `day:${day}`;
  return new StorySession(ctx, (s) => new Hunt(s, data, rumour, seed).play());
};
