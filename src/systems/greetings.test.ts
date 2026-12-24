import { describe, expect, test } from 'vitest';
import {
  AGAIN,
  areApart,
  areFriends,
  duringJummah,
  FRIENDS_PAUSE,
  GreetingPace,
  mannerOf,
  meets,
  mustHush,
  notices,
  onGreeting,
  PAUSE,
  PITCH_SPREAD,
  REPEAT,
  roleOf,
  tellGreeting,
  voiceOf,
  voicesOf,
  wordsOf,
} from './greetings';
import type { Cue, Greeting, Scene, Speaker } from './greetings';
import type { Vec3 } from './npc';

const cue = (id: string, who: string[], body: Cue['body'] = 'male'): Cue => ({
  id,
  body,
  for: who,
  at: 0,
  length: 1,
});
const CUES = [
  cue('clear', ['teacher', 'warm', 'student']),
  cue('deep', ['elder', 'warm']),
  cue('short', ['student']),
];
const man = (id: string, more: Partial<Speaker> = {}): Speaker => ({
  id,
  body: 'male',
  archetype: 'student',
  ...more,
});
const crowd = (more: Partial<Speaker> = {}) =>
  Array.from({ length: 300 }, (_, i) => man(`student-${i}`, more));

describe('whose voice', () => {
  test('it stays the same, and few recordings make many people', () => {
    const rates = new Set<number>();
    for (const s of crowd()) {
      const own = voiceOf(s, CUES)!;
      expect(voiceOf({ ...s }, CUES)).toEqual(own);
      expect(Math.abs(own.rate - 1)).toBeLessThanOrEqual(PITCH_SPREAD.male);
      rates.add(own.rate);
    }
    expect(rates.size).toBeGreaterThan(100);
  });

  test('the deep one for guards and older men, not for most students', () => {
    const guard = man('guard-1', { archetype: 'guard', person: 'guard' });
    expect(voiceOf(guard, CUES)?.cue.id).toBe('deep');
    const gardener = { archetype: 'shopkeeper', person: 'gardener' } as const;
    expect(voiceOf(man('shop', gardener), CUES)?.cue.id).toBe('deep');
    const heard = crowd().map((s) => voiceOf(s, CUES)!.cue.id);
    expect(heard).not.toContain('deep');
    // The one with a cap and a full beard.
    expect(voiceOf(man('x', { person: 'student_m3' }), CUES)?.cue.id).toBe(
      'deep',
    );
    expect(roleOf(man('x', { person: 'student_m5' }))).toBe('warm');
    expect(roleOf(man('x', { archetype: 'faculty' }))).toBe('teacher');
  });

  test('the first recording for a role is the usual one', () => {
    // The students have one of their own; "clear" lends itself now and then.
    const usual = [
      cue('short', ['student']),
      cue('clear', ['teacher', 'warm', 'student']),
    ];
    const n = crowd().filter((s) => voiceOf(s, usual)!.cue.id === 'short');
    expect(n.length).toBeGreaterThan(150);
    expect(n.length).toBeLessThan(210);
  });

  test('the very short one in passing only, and the same for the same man', () => {
    const quick = { ...cue('quick', ['student']), passing: true };
    const said = (s: Speaker, kind: Greeting['kind']) =>
      voicesOf(s, [...CUES, quick], kind).map((v) => v.cue.id);
    for (const s of crowd()) {
      const usual = voiceOf(s, CUES)!.cue.id;
      expect(said(s, 'notice')).toEqual([usual, 'quick']);
      expect(said(s, 'friends')).toEqual(['quick', usual]);
      expect(said(s, 'talk')).toEqual([usual]);
    }
    for (const s of crowd({ body: 'female' }))
      expect(said(s, 'friends')).toEqual([]);
  });

  test('a woman never gets a man’s voice; one line gives her her own', () => {
    for (const s of crowd({ body: 'female' }))
      expect(voiceOf(s, CUES)).toBeUndefined();
    const hers = cue('hers', ['student', 'teacher'], 'female');
    for (const s of crowd({ body: 'female' }))
      expect(voiceOf(s, [...CUES, hers])?.cue.id).toBe('hers');
    for (const s of crowd())
      expect(voiceOf(s, [...CUES, hers])?.cue.body).toBe('male');
  });
});

describe('Hello', () => {
  const hers = cue('hers', ['student'], 'female');
  const cues = [
    ...CUES,
    hers,
    { ...cue('hello', ['student'], 'female'), hello: true },
  ];
  const said = (
    s: Speaker,
    kind: Greeting['kind'],
    listener?: Speaker['body'],
  ) => voicesOf(s, cues, kind, listener).map((v) => v.cue.id);
  test('only from a woman to a woman who is her friend', () => {
    let first = 0;
    for (const s of crowd({ body: 'female' })) {
      expect(said(s, 'friends', 'male')).toEqual(['hers']);
      expect(said(s, 'friends')).toEqual(['hers']);
      expect(said(s, 'notice', 'female')).toEqual(['hers']);
      expect(said(s, 'talk', 'female')).toEqual(['hers']);
      const friends = said(s, 'friends', 'female');
      expect([...friends].sort()).toEqual(['hello', 'hers']);
      first += Number(friends[0] === 'hello');
    }
    // About half of them say it first.
    expect(first).toBeGreaterThan(110);
    expect(first).toBeLessThan(190);
    for (const s of crowd())
      expect(said(s, 'friends', 'female')).not.toContain('hello');
  });
  test('the line on the screen says what is heard', () => {
    expect(wordsOf({ hello: true })).toBe('Hello');
    expect(wordsOf({})).toBe('Assalam-o-Alaikum');
  });
});

describe('where nobody speaks', () => {
  const open: Scene = {
    playing: true,
    overlay: null,
    game: false,
    camera: false,
    quran: false,
    jummah: false,
    place: undefined,
  };
  test('aloud outside and in halls, a whisper in the library', () => {
    expect(mannerOf(open, 'notice')).toBe('aloud');
    expect(mannerOf({ ...open, place: 'cafe' }, 'friends')).toBe('aloud');
    expect(mannerOf({ ...open, place: 'library' }, 'notice')).toBe('whisper');
    expect(
      mannerOf({ ...open, place: 'library', overlay: 'dialogue' }, 'talk'),
    ).toBe('whisper');
  });
  test.each([
    ['prayer place', { place: 'prayer' }],
    ['prayer room', { place: 'prayer_room' }],
    ['washroom', { place: 'washroom' }],
    ['the phone, so also Quran, prayer, dua and tasbeeh', { overlay: 'phone' }],
    ['the menu', { overlay: 'pause' }],
    ['a recitation', { quran: true }],
    ['Jummah', { jummah: true }],
    ['a mini-game or story', { game: true }],
    ['taking a picture', { camera: true }],
    ['the loading screen', { playing: false }],
  ] as [string, Partial<Scene>][])('silent: %s', (_, change) => {
    const scene = { ...open, ...change };
    for (const kind of ['notice', 'friends', 'talk'] as const)
      expect(mannerOf(scene, kind)).toBe('silent');
    // And whoever is speaking stops.
    expect(mustHush(scene)).toBe(true);
  });
  test('a conversation begins with a salam, and nobody else joins in', () => {
    const talk = { ...open, overlay: 'dialogue' };
    expect(mannerOf(talk, 'talk')).toBe('aloud');
    expect(mannerOf(talk, 'notice')).toBe('silent');
    expect(mustHush(talk)).toBe(false);
    expect(mustHush(open)).toBe(false);
  });
  test('Jummah is on Friday only', () => {
    expect(duringJummah(4, 13 * 60 + 15)).toBe(true);
    expect(duringJummah(4, 12 * 60)).toBe(false);
    expect(duringJummah(4, 14 * 60)).toBe(false);
    expect(duringJummah(3, 13 * 60 + 15)).toBe(false);
  });
});

describe('who notices whom', () => {
  // Yaw 0 looks along -z.
  const at = (x: number, z: number, yaw: number, y = 0) => ({
    position: [x, y, z] as Vec3,
    yaw,
  });
  test('near and face to face', () => {
    const player = at(0, 0, 0);
    expect(notices(at(0, -2, Math.PI), player)).toBe(true);
    expect(notices(at(0, -3, Math.PI), player)).toBe(false);
    expect(notices(at(0, -2, 0), player)).toBe(false); // turns their back
    expect(notices(at(0, 2, 0), player)).toBe(false); // behind the player
    expect(notices(at(0, -2, Math.PI, 3.5), player)).toBe(false); // upstairs
  });
  test('friends come from apart, stop and look at each other', () => {
    const a = at(0, 0, 0);
    expect(areApart(a, at(0, -4, Math.PI))).toBe(true);
    expect(meets(a, at(0, -1.2, Math.PI))).toBe(true);
    expect(meets(a, at(0, -1.2, 0))).toBe(false); // one behind the other in a queue
    expect(meets(a, at(0, -2, Math.PI))).toBe(false);
  });
  test('some know each other, whichever is asked first', () => {
    let friends = 0;
    for (let i = 0; i < 500; i += 1) {
      const known = areFriends(`a${i}`, `b${i}`);
      expect(areFriends(`b${i}`, `a${i}`)).toBe(known);
      friends += Number(known);
    }
    expect(friends).toBeGreaterThan(140);
    expect(friends).toBeLessThan(260);
  });
});

describe('pace', () => {
  test('a pause between greetings, and minutes for the same person', () => {
    const pace = new GreetingPace();
    expect(pace.may('notice', 'a', 0)).toBe(true);
    pace.greeted(['a'], 0);
    expect(pace.may('notice', 'b', PAUSE - 0.1)).toBe(false);
    expect(pace.may('notice', 'b', PAUSE)).toBe(true);
    expect(pace.may('friends', 'b', PAUSE)).toBe(false);
    expect(pace.may('friends', 'b', FRIENDS_PAUSE)).toBe(true);
    expect(pace.may('notice', 'a', AGAIN - 1)).toBe(false);
    expect(pace.may('notice', 'a', AGAIN)).toBe(true);
    expect(AGAIN).toBeGreaterThanOrEqual(180);
  });
  test('who is spoken to does not wait, but does not repeat either', () => {
    const pace = new GreetingPace();
    pace.greeted(['a'], 0);
    expect(pace.may('talk', 'b', 1)).toBe(true);
    expect(pace.may('talk', 'a', 1)).toBe(false);
  });
  test('one voice at a time, no recording twice in a row', () => {
    const pace = new GreetingPace();
    pace.greeted(['a'], 0, { cue: 'short', length: 1.3 });
    expect(pace.mayVoice('clear', 1)).toBe(false);
    expect(pace.mayVoice('clear', 3)).toBe(true);
    expect(pace.mayVoice('short', 60)).toBe(false);
    // A greeting by nod and text lies between them.
    pace.greeted(['b'], 20);
    expect(pace.mayVoice('short', 40)).toBe(true);
  });
  test('no recording again within seconds, also with another between them', () => {
    const pace = new GreetingPace();
    pace.greeted(['a'], 0, { cue: 'hers', length: 1 });
    pace.greeted(['b'], 3, { cue: 'clear', length: 1 });
    expect(pace.mayVoice('hers', 6)).toBe(false);
    expect(pace.mayVoice('hers', 1 + REPEAT)).toBe(true);
  });
  test('it does not remember everybody for ever', () => {
    const pace = new GreetingPace();
    for (let i = 0; i < 1000; i += 1) pace.greeted([`p${i}`], i * PAUSE);
    expect(
      (pace as unknown as { people: Map<string, number> }).people.size,
    ).toBeLessThan(230);
  });
});

test('others hear of a greeting until they stop listening', () => {
  const heard: Greeting[] = [];
  const stop = onGreeting((g) => heard.push(g));
  const greeting: Greeting = {
    kind: 'notice',
    speaker: 'guard-1',
    listener: 'player',
    bodies: ['male', 'female'],
    at: [0, 0, 0],
    voiced: true,
    whispered: false,
  };
  tellGreeting(greeting);
  stop();
  tellGreeting(greeting);
  expect(heard).toEqual([greeting]);
});
