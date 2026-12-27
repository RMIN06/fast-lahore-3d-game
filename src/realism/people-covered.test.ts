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
  personFile,
  realClips,
  standIn,
} from './people-fixture';
import { hairOf, parseVeils } from './people-socks';
import type { VeilSet } from './people-socks';
import { SKIN_TONES } from '../systems/save';

// No uncovered woman can appear in this game (owner's rule). Three nets, each on its
// own; the fourth looks at the running game (tests/covered.spec.ts).

const WOMEN = (Object.keys(PEOPLE) as PersonId[]).filter(isWoman);
let clips: ClipSet;
let veils: VeilSet;
let files: (id: PersonId) => PersonAsset;
let open: (id: PersonId) => PersonAsset;
beforeAll(async () => {
  clips = realClips();
  veils = parseVeils(personFile('veils'), clips.skeleton.names);
  files = await openFiles(clips);
  open = await openBodies(clips);
}, 60_000);
afterEach(() => {
  vi.useRealTimers();
  installStandIns(clips);
});

describe('1: the register', () => {
  test('every female body stands in it, and nobody else', () => {
    expect(Object.keys(COVERED_BODIES).sort()).toEqual([...WOMEN].sort());
    const ids = readdirSync('public/world/people')
      .filter((f) => f.startsWith('student_f'))
      .map((f) => f.replace('.glb', ''));
    expect(ids.sort()).toEqual([...WOMEN].sort());
    const needed = WOMEN.filter((id) => COVERED_BODIES[id] === 'veil');
    expect([...veils.keys()].sort()).toEqual(needed.sort());
    expect(personFile('veils').byteLength).toBeLessThan(220_000);
  });

  test('a new body without an entry is refused', () => {
    expect(() =>
      covered('student_f9' as PersonId, files('student_f1'), veils),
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

  test('the file itself has hair: the tests above look at the right thing', () => {
    for (const id of WOMEN.filter((w) => COVERED_BODIES[w] === 'veil')) {
      const raw = files(id);
      const isHair = hairOf(raw.geometry);
      expect(raw.geometry.getIndex()!.array.some((v) => isHair(v))).toBe(true);
      const eye = new Modesty(new Mannequin(id, raw, clips), 0);
      expect(eye.hair).toBeGreaterThan(300);
      expect(eye.look(MOMENTS[0]!).skin).toBeGreaterThan(20);
    }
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
    expect(naming(/world\/people\/\$\{|student_f\d?\.glb/)).toEqual([own[1]]);
    expect(naming(/mergeLevels\(/)).toEqual(own);
    // The uncovered files: only this test asks for them.
    expect(naming(/openFiles/)).toEqual([own[0]]);
    expect(naming(/markCovered\(/)).toEqual(
      [own[0], 'src/realism/people-covered.ts'].sort(),
    );
  });
});

describe('when a scarf cannot be loaded', () => {
  type People = typeof import('./people');
  /** The loader as on a new page: nobody is in its memory yet. */
  const newPage = (): Promise<People> => {
    vi.resetModules();
    return import('./people');
  };
  /** As in people.ts, with the files of this folder. */
  const real = (people: People, withVeils: () => VeilSet | undefined) => {
    people.peopleSource.clips = () => Promise.resolve(clips);
    people.peopleSource.person = async (id) =>
      covered(id, files(id), withVeils());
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

  test('somebody whose scarf is in her own file comes instead', async () => {
    const people = await newPage();
    real(people, () => undefined);
    const { value } = await wait(people.loadPerson('student_f1'));
    expect(value!.person).toBe('student_f4');
    expect(isCovered(value!)).toBe(true);
    // The next time her scarf is there, and so is she.
    vi.useRealTimers();
    real(people, () => veils);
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

  test('a scarf that lacks a level counts as none', () => {
    const half = new Map([
      ['student_f2', veils.get('student_f2')!.slice(0, 2)],
    ]);
    expect(() => covered('student_f2', files('student_f2'), half)).toThrow(
      /no scarf/,
    );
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
