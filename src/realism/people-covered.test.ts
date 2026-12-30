import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Color, SkinnedMesh } from 'three';
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { ARMS_UP, Mannequin, MOMENTS } from '../dev/people/cloth';
import { Modesty } from '../dev/people/modest';
import { PEOPLE, PersonRig, SCARF_AT } from './people';
import type { PersonAsset, PersonId } from './people';
import type { ClipSet } from './people-clips';
import {
  APART,
  apart,
  covered,
  COVERED_BODIES,
  isCovered,
  isWoman,
  markCovered,
  OWN_SCARF,
  SCARVES,
  scarfOf,
} from './people-covered';
import {
  installStandIns,
  openBodies,
  openFiles,
  realClips,
  standIn,
} from './people-fixture';
import { hairOf, headCloth } from './people-socks';
import { cutLimbs } from '../minigames/hands/limbs';
import { forSport } from '../minigames/sports/outfit';
import { SKIN_TONES } from '../systems/save';

// No uncovered woman can appear in this game (owner's rule). Three nets, each on its
// own; the fourth looks at the running game (tests/covered.spec.ts).

/** Roughness of hair in the files, out of 255. */
const HAIR = 173;
const WOMEN = (Object.keys(PEOPLE) as PersonId[]).filter(isWoman);
let clips: ClipSet;
let files: (id: PersonId) => PersonAsset;
let open: (id: PersonId) => PersonAsset;
beforeAll(async () => {
  clips = realClips();
  files = await openFiles(clips);
  open = await openBodies(clips);
}, 60_000);
afterEach(() => {
  vi.useRealTimers();
  installStandIns(clips);
});

describe('1: the register', () => {
  test('every female body stands in it, and nobody else', () => {
    expect([...COVERED_BODIES].sort()).toEqual([...WOMEN].sort());
    const ids = readdirSync('public/world/people')
      .filter((f) => f.startsWith('student_f'))
      .map((f) => f.replace('.glb', ''));
    expect(ids.sort()).toEqual([...WOMEN].sort());
  });

  test('a new body without an entry is refused', () => {
    expect(() =>
      covered('student_f9' as PersonId, files('student_f1')),
    ).toThrow(/COVERED_BODIES/);
  });
});

describe('2: what the loader gives back', () => {
  test.each(WOMEN)(
    '%s: no hair and no skin but face and hands',
    (id) => {
      const body = open(id);
      expect(isCovered(body)).toBe(true);
      const isHair = hairOf(body.geometry);
      const points = body.geometry.getAttribute('position').count;
      // Not even left over in the memory of the graphics card.
      for (let v = 0; v < points; v += 1)
        if (isHair(v)) expect.fail(`hair ${v}`);
      const who = new Mannequin(id, body, clips);
      for (const level of [0, 1, 2]) {
        const eye = new Modesty(who, level);
        expect(eye.hair).toBe(0);
        const all = [...MOMENTS, ARMS_UP]
          .filter((_, i) => level === 0 || i % 3 === 0)
          .map((m) => ({ name: m.name, ...eye.look(m) }))
          .sort((a, b) => b.skin - a.skin);
        const [worst] = all;
        if (process.env.SHOW)
          console.warn(
            id,
            level,
            all
              .slice(0, 4)
              .map((m) => `${m.name}: ${m.skin.toFixed(1)} (${m.where})`)
              .join(' | '),
          );
        expect(worst!.skin, `${worst!.name}: ${worst!.where}`).toBeLessThan(
          [3, 5, 8][level]!,
        );
      }
      who.rig.dispose();
    },
    180_000,
  );

  test('the test above sees hair and bare arms when there are any', () => {
    const body = files('student_f2');
    const mask = body.geometry.getAttribute('mask').array;
    const isScarf = headCloth(body.geometry);
    const at = body.geometry.getAttribute('position').array;
    for (let v = 0; v < at.length / 3; v += 1)
      if (isScarf(v)) mask[v * 4] = HAIR;
      else if (Math.abs(at[v * 3]!) > 0.4) mask[v * 4 + 1] = 255;
    const eye = new Modesty(new Mannequin('student_f2', body, clips), 0);
    expect(eye.hair).toBeGreaterThan(300);
    expect(eye.look(MOMENTS[0]!).skin).toBeGreaterThan(20);
  });

  test.each(WOMEN)('%s: loose clothes, long kameez over wide shalwar', (id) => {
    const { geometry, ranges, joints } = open(id);
    const { names } = clips.skeleton;
    const joint = (name: string, k: number) =>
      joints[names.indexOf(name) * 3 + k]!;
    const at = geometry.getAttribute('position').array;
    const index = geometry.getIndex()!.array;
    const mask = geometry.getAttribute('mask').array;
    for (const { start, count } of ranges.slice(0, 2)) {
      const cloth = [...index.slice(start, start + count)].filter(
        (v) => mask[v * 4 + 2]! > 127,
      );
      const wide = (from: number, to: number, k: 0 | 2) => {
        const x = cloth
          .filter(
            (v) =>
              at[v * 3]! > 0 && at[v * 3 + 1]! > from && at[v * 3 + 1]! < to,
          )
          .map((v) => at[v * 3 + k]!);
        return Math.max(...x) - Math.min(...x);
      };
      // One leg in the middle of the shin, where a leg is about 0.1 m wide.
      const shin = (joint('calf_l', 1) + joint('foot_l', 1)) / 2;
      if (process.env.SHOW)
        console.warn(
          id,
          [0, 2].map((k) => wide(shin - 0.07, shin + 0.07, k as 0 | 2)),
        );
      expect(wide(shin - 0.07, shin + 0.07, 0)).toBeGreaterThan(0.135);
      expect(wide(shin - 0.07, shin + 0.07, 2)).toBeGreaterThan(0.135);
    }
  });

  test.each(WOMEN)('%s: dressed for sport the whole scarf stays', (id) => {
    const body = open(id);
    const { names } = clips.skeleton;
    const mask = body.geometry.getAttribute('mask').array;
    const scarf = ({
      geometry,
      ranges,
    }: Pick<PersonAsset, 'geometry' | 'ranges'>) =>
      ranges.map(
        ({ start, count }) =>
          geometry
            .getIndex()!
            .array.slice(start, start + count)
            .filter((v) => mask[v * 4 + 3] === OWN_SCARF).length,
      );
    const cut = forSport(
      body,
      (name, k) => body.joints[names.indexOf(name) * 3 + k]!,
    );
    expect(cut.bag).toBe(false);
    expect(scarf(cut)).toEqual(scarf(body));
    expect(Math.min(...scarf(body))).toBeGreaterThan(100);
  });

  test.each(WOMEN)('%s: her own arms and legs come without hair', (id) => {
    const geometry = cutLimbs(open(id), clips.skeleton.names);
    const isHair = hairOf(geometry);
    const points = geometry.getAttribute('position').count;
    for (let v = 0; v < points; v += 1) expect(isHair(v)).toBe(false);
  });
});

describe('3: there is no second way in', () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
    );
  const sources = walk('src')
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((f) => ({ f: f.replaceAll('\\', '/'), s: readFileSync(f, 'utf8') }));
  const naming = (what: RegExp) =>
    sources.filter(({ s }) => what.test(s)).map(({ f }) => f);

  test('bodies are read and unpacked in people.ts and in the test helper only', () => {
    const own = ['src/realism/people-fixture.ts', 'src/realism/people.ts'];
    expect(naming(/peopleSource/)).toEqual(own);
    // students.ts names the files too, for one thing only: the student card has them
    // downloaded early. It hands them to the line of downloads and never sees what is in them.
    const names = 'src/systems/students.ts',
      card = 'src/ui/AvatarView.tsx';
    expect(naming(/world\/people\/\$\{|student_f\d?\.glb/)).toEqual([
      own[1],
      names,
    ]);
    expect(naming(/figureFiles/)).toEqual([names, card]);
    const text = (file: string) => sources.find(({ f }) => f === file)!.s;
    expect(text(card).match(/figureFiles\(/g)).toHaveLength(1);
    expect(text(card)).toContain('favour(figureFiles(');
    for (const file of [names, card])
      expect(text(file)).not.toMatch(/loadFile|fetched|GLTFLoader|fetch\(/);
    expect(naming(/mergeLevels\(/)).toEqual(own);
    expect(naming(/\bmerging\(/)).toEqual([own[1]]);
    // The uncovered files: only this test asks for them.
    expect(naming(/openFiles/)).toEqual([own[0]]);
    expect(naming(/markCovered\(/)).toEqual(
      [own[0], 'src/realism/people-covered.ts'].sort(),
    );
  });
});

describe('when a woman cannot be loaded, or not covered', () => {
  type People = typeof import('./people');
  /** The loader as on a new page: nobody is in its memory yet. */
  const newPage = (): Promise<People> => {
    vi.resetModules();
    return import('./people');
  };
  /** The loader of people.ts with the files of this folder; `spoil` breaks one. */
  const real = (
    people: People,
    spoil: (id: PersonId, body: PersonAsset) => void = () => undefined,
  ) => {
    people.peopleSource.clips = () => Promise.resolve(clips);
    people.peopleSource.person = async (id) => {
      const body = files(id);
      spoil(id, body);
      return covered(id, body);
    };
  };
  /** Changes the scarf of one level into something else. */
  const lose = (
    { geometry, ranges }: PersonAsset,
    level: number,
    to: number,
  ) => {
    const isScarf = headCloth(geometry);
    const mask = geometry.getAttribute('mask').array;
    const { start, count } = ranges[level]!;
    for (const v of geometry.getIndex()!.array.slice(start, start + count))
      if (isScarf(v)) mask[v * 4] = to;
  };
  const wait = async <T>(what: Promise<T>) => {
    vi.useFakeTimers();
    const done = what.then(
      (value) => ({ value }),
      (error: unknown) => ({ error }),
    );
    await vi.advanceTimersByTimeAsync(60_000);
    return (await done) as { value?: T; error?: unknown };
  };

  test('another woman comes instead, and she herself the next time', async () => {
    const people = await newPage();
    real(people, (id, body) => {
      if (id === 'student_f1') lose(body, 0, 200);
    });
    const { value } = await wait(people.loadPerson('student_f1'));
    expect(value!.person).toBe('student_f4');
    expect(isCovered(value!)).toBe(true);
    vi.useRealTimers();
    real(people);
    expect((await people.loadPerson('student_f1')).person).toBe('student_f1');
  });

  test('or nobody, when that fails too', async () => {
    const people = await newPage();
    people.peopleSource.clips = () => Promise.resolve(clips);
    people.peopleSource.person = (id) =>
      id === 'student_f3'
        ? Promise.resolve(files(id)) // a loader that forgot the scarf
        : Promise.reject(new Error('offline'));
    vi.useFakeTimers();
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const rig = new people.PersonRig('student_f3', 0.5);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(rig.ready).toBe(false);
    expect(rig.group.children).toHaveLength(0);
    rig.dispose();
    quiet.mockRestore();
  });

  test('no scarf or any hair in one level is enough to refuse a body', () => {
    for (const level of [0, 1, 2]) {
      const bald = files('student_f2');
      lose(bald, level, 200);
      expect(() => covered('student_f2', bald)).toThrow(/no scarf/);
      const loose = files('student_f2');
      const { start } = loose.ranges[level]!;
      const v = loose.geometry.getIndex()!.array[start]!;
      loose.geometry.getAttribute('mask').array.set([HAIR, 0, 0, 0], v * 4);
      expect(() => covered('student_f2', loose)).toThrow(/hair/);
    }
  });

  test('she keeps her own colours, on the skin of the body that is shown', () => {
    const rig = new PersonRig('student_f3', 0.5);
    const [outfit, skin] = [new Color('#3f6f8f'), new Color('#b07a52')];
    rig.tint(outfit, skin);
    const material = standIn(clips).material;
    markCovered(material);
    rig.attach({ ...standIn(clips), material, person: 'student_f4' }, clips);
    const data = (rig.group.children[0] as SkinnedMesh).skeleton.boneMatrices;
    expect(data[SCARF_AT - 4]).toBeCloseTo(
      skin.r / PEOPLE.student_f4.skin[0]!,
      4,
    );
    rig.dispose();
  });
});

describe('colours', () => {
  test('one for each look, always the same, never that of the kameez', () => {
    const used = new Map<string, number>();
    for (const id of WOMEN)
      for (const cloth of PEOPLE[id].tint)
        for (const tone of SKIN_TONES) {
          const outfit = new Color(cloth);
          const scarf = scarfOf(id, outfit, new Color(tone));
          expect(scarfOf(id, new Color(cloth), new Color(tone))).toBe(scarf);
          // Seen from afar nobody may seem to go without a scarf.
          expect(apart(scarf as Color, new Color(tone))).toBeGreaterThan(APART);
          expect(apart(scarf, outfit), `${id} ${cloth}`).toBeGreaterThan(APART);
          const name = `#${scarf.getHexString()}`;
          used.set(name, (used.get(name) ?? 0) + 1);
        }
    expect([...used.keys()].sort()).toEqual([...SCARVES].sort());
  });

  test('it travels behind those of cloth and skin; a scarf in the picture is marked', () => {
    const rig = new PersonRig('student_f4', 0.5);
    const body = open('student_f4');
    rig.attach(body, clips);
    const outfit = new Color('#2e4a63');
    rig.tint(outfit, new Color('#b07a52'), 1, new Color('#8a6067'));
    const data = (rig.group.children[0] as SkinnedMesh).skeleton.boneMatrices;
    new Color('#8a6067')
      .toArray()
      .forEach((v, k) => expect(data[SCARF_AT + k]).toBeCloseTo(v, 5));
    const mask = body.geometry.getAttribute('mask').array;
    const index = body.geometry.getIndex()!.array;
    for (const { start, count } of body.ranges)
      expect(
        index
          .slice(start, start + count)
          .some((v) => mask[v * 4 + 3] === OWN_SCARF),
      ).toBe(true);
    rig.dispose();
  });
});
