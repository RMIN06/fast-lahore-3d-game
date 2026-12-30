import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadedCampus } from '../world/campus';
import { filmNext, TRIES } from './next';
import { lineOf, openingData } from './places';
import { placeAt } from '../minigames/world/data';
import {
  cuesOf,
  endOf,
  FIRST,
  itemAt,
  LAST,
  mouthOf,
  rollPlan,
  secondsOf,
  VOICES,
} from './roll';
import type { VoiceId } from './roll';
import { clockAt, filmOf, shotAt } from './timeline';

const ids = Object.keys(VOICES) as VoiceId[];

describe('the roll call', () => {
  it('goes on as long as the campus needs, without a gap', () => {
    const plan = rollPlan(300);
    expect(endOf(plan)).toBeGreaterThanOrEqual(300);
    plan.slice(1).forEach((p, i) => {
      expect(p.at).toBeCloseTo(plan[i]!.at + plan[i]!.long, 9);
    });
    // The same beginning, however far one looks ahead: page and worker agree.
    expect(rollPlan(40)).toEqual(plan.slice(0, rollPlan(40).length));
  });

  it.each([0, 3.3, 11, 47.2, 180])(
    'ends after whoever speaks when all is ready at %s s',
    (ready) => {
      const plan = rollPlan(ready, ready),
        from = plan.length - LAST.length;
      expect(plan.slice(from).map((p) => p.text)).toEqual(
        LAST.map((p) => p.text),
      );
      expect(plan[from]!.at).toBeGreaterThanOrEqual(ready);
      // Everybody of the beginning is heard, and nobody has to wait long after it.
      expect(from).toBeGreaterThanOrEqual(FIRST.length);
      if (from > FIRST.length) expect(plan[from]!.at - ready).toBeLessThan(5);
      // What was ordered before the end was known stays as it was.
      expect(rollPlan(ready + 9).slice(0, from)).toEqual(plan.slice(0, from));
    },
  );

  it('answers every number', () => {
    const plan = rollPlan(200, 60);
    plan.slice(0, -LAST.length).forEach((p, i) => {
      if (/^00L-\d/.test(p.text)) expect(plan[i + 1]!.cut).toBeDefined();
    });
  });

  it('shows a word as long as its voice speaks', () => {
    for (const p of rollPlan(120, 100)) {
      if (!p.voice) continue;
      const end = p.at + (p.before ?? 0) + secondsOf(p.voice);
      expect(end).toBeLessThanOrEqual(p.at + p.long + 1e-9);
      const said = cuesOf(p).find((c) => c.name === `voice:${p.voice}`);
      expect(said?.at).toBeCloseTo(p.at + (p.before ?? 0));
      expect(itemAt([p], said!.at + 0.01)?.text).toBe(p.text);
    }
  });

  it('uses no real roll number', () => {
    for (const p of rollPlan(300, 200))
      for (const n of p.text.match(/\d+[A-Z]-\d+/g) ?? [])
        expect(n).toMatch(/^00L-0\d{3}$/);
  });
});

describe('the voices', () => {
  it('are short, and their mouths move', () => {
    for (const id of ids) {
      expect(secondsOf(id), id).toBeGreaterThan(0.2);
      expect(secondsOf(id), id).toBeLessThan(3.5);
      const open = Array.from({ length: 100 }, (_, i) => mouthOf(id, i / 25));
      // What is not recorded is only read: nobody moves the mouth without a sound.
      if (VOICES[id][1]) expect(Math.max(...open), id).toBeGreaterThan(0.6);
      else expect(Math.max(...open), id).toBe(0);
      expect(mouthOf(id, secondsOf(id) + 0.2)).toBe(0);
      expect(mouthOf(id, -0.1)).toBe(0);
    }
  });
});

it('has a recording of what the owner asked for', () => {
  for (const id of [
    'present-a',
    'present-b',
    'present-c',
    'present-d',
    'hero-m',
    'hero-f',
    'wrong',
  ] as const)
    expect(VOICES[id][1], id).toBeGreaterThan(1000);
});

describe('the film', () => {
  it.each(['male', 'female'] as const)('is of one piece (%s)', (body) => {
    const film = filmOf(body);
    expect(film.seconds).toBeGreaterThan(25);
    expect(film.seconds).toBeLessThan(45);
    film.shots.forEach((s, i) => {
      expect(shotAt(film, film.starts[i]! + 0.001)).toBe(i);
      expect(shotAt(film, film.starts[i]! + s.long - 0.001)).toBe(i);
      for (const c of s.cues) {
        expect(c.at).toBeGreaterThanOrEqual(0);
        expect(c.at).toBeLessThan(s.long);
      }
      if (!s.says) return;
      // The voice comes with its word and is over before the cut.
      const c = s.cues.find((x) => x.name === `voice:${s.says}`);
      expect(c?.at).toBe(s.word);
      expect(c!.at + secondsOf(s.says)).toBeLessThan(s.long);
    });
    // No picture is too late: the shot is found from any other one before it.
    expect(shotAt(film, film.seconds + 5)).toBe(film.shots.length - 1);
  });

  it('gives a man and a woman their own voice, and calls her sister', () => {
    const says = (body: 'male' | 'female') =>
      filmOf(body).shots.map((s) => s.says);
    expect(says('male')).toEqual(
      expect.arrayContaining(['hero-m', 'sorry-m', 'danish', 'wrong']),
    );
    expect(says('female')).toEqual(
      expect.arrayContaining(['hero-f', 'sorry-f', 'danish-f', 'wrong']),
    );
    expect(says('female')).not.toContain('danish');
  });

  it('runs its clock from the gate to the door', () => {
    const film = filmOf('male');
    expect(clockAt(film, -1)).toBe(14);
    expect(clockAt(film, film.inside)).toBeCloseTo(59.9);
    expect(clockAt(film, 99)).toBeCloseTo(59.9);
  });

  it('knows its places on the campus', () => {
    const { campus } = loadedCampus;
    const lane = lineOf(campus, openingData.lane);
    expect(lane.long).toBeGreaterThan(20);
    expect(
      lane.ahead[0] * lane.right[0] + lane.ahead[1] * lane.right[1],
    ).toBeCloseTo(0);
    for (const p of [
      openingData.crossing,
      openingData.ground,
      openingData.classroom,
      ...openingData.door,
    ])
      expect(placeAt(campus, p).every(Number.isFinite)).toBe(true);
  });
});

describe('waiting for the film', () => {
  const now = {
    busy: false,
    began: false,
    tries: 0,
    mapComes: false,
    place: true,
    waited: 0,
  };
  it('asks when there is a place, and gives up only when nothing comes', () => {
    expect(filmNext(now)).toBe('ask');
    expect(filmNext({ ...now, busy: true })).toBe('wait');
    expect(filmNext({ ...now, began: true })).toBe('end');
    expect(filmNext({ ...now, tries: TRIES })).toBe('end');
    const none = { ...now, place: false };
    expect(filmNext({ ...none, waited: 24_000 })).toBe('wait');
    expect(filmNext({ ...none, waited: 26_000 })).toBe('end');
    expect(filmNext({ ...none, mapComes: true, waited: 200_000 })).toBe('wait');
    expect(filmNext({ ...none, mapComes: true, waited: 241_000 })).toBe('end');
  });
});

describe('once per browser', () => {
  afterEach(() => vi.unstubAllGlobals());
  const browser = () => {
    const kept = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    });
  };
  it('waits for a new visitor, and not for whoever saw this or the old one', async () => {
    const { openingSeen, openingWaits } = await import('./store');
    const { writeKept } = await import('../systems/keep');
    browser();
    expect(openingWaits()).toBe(true);
    openingSeen();
    expect(openingWaits()).toBe(false);
    browser();
    writeKept('last-night', { seen: true });
    expect(openingWaits()).toBe(false);
  });
});
