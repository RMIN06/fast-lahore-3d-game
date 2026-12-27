import { describe, expect, test } from 'vitest';
import { existsSync, statSync } from 'node:fs';
import { TOPICS } from '../../fx/sounds';
import { useConductStore } from '../../state/conduct-store';
import { isLoop, SOUND_NAMES } from '../../world/audio-library';
import { badTexts, testContext } from '../kit/testing';
import { isPrayerPlace } from '../kit/ground';
import { Air, EARLY, LATE } from './air';
import { BREAKS } from './breaks';
import { callData, CUES, LINES, recordings, waiting, wordsOf } from './calls';
import type { Cue } from './calls';
import { radioData } from './data';
import { FACE_IDS } from './faces';
import { placeOf, RadioSession } from './story';
import { guess } from './voice';

const data = radioData(),
  calls = callData();

test('every break of the phone app has its words, and its sounds are in the library', () => {
  expect(data.breaks.map((b) => b.id).sort()).toEqual(
    BREAKS.map((b) => b.id).sort(),
  );
  for (const b of BREAKS) {
    expect(isLoop(b.loop), b.loop).toBe(true);
    for (const name of b.singles?.names ?? []) {
      expect(SOUND_NAMES, name).toContain(name);
      expect(isLoop(name), name).toBe(false);
    }
  }
});

describe('the twelve calls', () => {
  test('four in Urdu, four in English, four mixed, each with a face', () => {
    for (const tongue of ['Urdu', 'English', 'Mixed'])
      expect(calls.filter((c) => c.tongue === tongue)).toHaveLength(4);
    expect([...FACE_IDS].sort()).toEqual(calls.map((c) => c.id).sort());
  });

  test.each(calls.map((c) => [c.id, c] as const))(
    '%s: every way through it is a whole call of 25 to 70 seconds',
    (_, call) => {
      const ways: number[] = [];
      const seen = new Set<string>();
      const go = (id: (typeof LINES)[number], s: number, parts: number) => {
        seen.add(id);
        const line = call.lines[id];
        const now = s + guess(line.text).long;
        if (!line.answers) {
          expect(parts).toBeGreaterThanOrEqual(4);
          expect(parts).toBeLessThanOrEqual(6);
          ways.push(now);
          return;
        }
        for (const [text, next] of line.answers) {
          expect(Number(next[0])).toBeGreaterThan(Number(id[0]));
          go(next, now + 0.65 + text.length * 0.034, parts + 1);
        }
      };
      go('1', 0, 1);
      expect([...seen].sort()).toEqual([...LINES].sort());
      expect(Math.min(...ways)).toBeGreaterThan(25);
      expect(Math.max(...ways)).toBeLessThan(70);
      // The first two answers and the last two lead to different places.
      for (const id of ['1', '4'] as const) {
        const [a, b] = call.lines[id].answers!;
        expect(a[1]).not.toBe(b[1]);
      }
      const texts = LINES.map((l) => call.lines[l].text);
      expect(badTexts(texts.map(wordsOf))).toEqual([]);
      for (const l of LINES)
        expect(call.lines[l].text.includes('|')).toBe(
          call.lines[l].cue !== undefined,
        );
    },
  );

  test('every button is wanted somewhere, and its sound exists', () => {
    const wanted = new Set(
      calls.flatMap((c) => LINES.map((l) => c.lines[l].cue)),
    );
    const { recipes } = TOPICS.find((t) => t.topic === 'radio')!;
    for (const cue of CUES) {
      expect(wanted.has(cue), cue).toBe(true);
      expect(Object.keys(recipes)).toContain(cue);
    }
  });

  test('recordings: small, complete files, and every line lies inside', () => {
    let bytes = 0;
    for (const [id, r] of Object.entries(recordings())) {
      const call = calls.find((c) => c.id === id)!;
      const file = `public${r.file}`;
      expect(existsSync(file), file).toBe(true);
      bytes += statSync(file).size;
      for (const [line, s] of Object.entries(r.lines)) {
        const { cue } = call.lines[line as '1'];
        expect(s.long).toBeGreaterThan(1.5);
        expect(s.long).toBeLessThan(22);
        expect(s.cue !== undefined).toBe(cue !== undefined);
        if (s.cue !== undefined) expect(s.cue).toBeLessThan(s.long);
        expect(Math.abs(s.mouth.length - s.long * 12)).toBeLessThan(3);
      }
    }
    expect(bytes).toBeLessThan(1_500_000);
  });

  test('three who wait: one of each tongue, nobody heard before', () => {
    const heard = new Set<string>();
    const plain = <T>(l: readonly T[]) => [...l];
    for (let i = 0; i < 4; i += 1) {
      const three = waiting(calls, heard, plain);
      expect(new Set(three.map((c) => c.id)).size).toBe(3);
      expect(three.some((c) => heard.has(c.id))).toBe(false);
      heard.add(three[0]!.id);
    }
    for (const c of calls) heard.add(c.id);
    expect(waiting(calls, heard, plain)).toHaveLength(3);
  });
});

describe('the meter', () => {
  test('the right button in the pause is worth more than the wrong one', () => {
    const good = new Air(),
      bad = new Air();
    for (let i = 0; i < 8; i += 1) {
      good.expect('horn', 5);
      expect(good.press('horn', 5.2)).toBe('sharp');
      bad.expect('horn', 5);
      expect(bad.press('donkey', 5.2)).toBe('wrong');
      expect(bad.missed(5 + LATE + 0.1)).toBe(true);
    }
    expect(good.combo).toBe(8);
    expect(good.meter).toBeGreaterThan(0.9);
    expect(good.stars).toBe(3);
    expect(bad.meter).toBeLessThan(0.2);
    expect(bad.listeners).toBeGreaterThan(0);
    expect(good.crowd).toBeGreaterThan(bad.crowd);
    expect(good.crowd).toBeLessThanOrEqual(data.people.listeners.length);
  });
  test('pressing everything all the time does not work', () => {
    const air = new Air();
    const before = air.meter;
    for (let i = 0; i < 12; i += 1) air.press('crowd', i);
    expect(air.meter).toBeLessThan(before);
    air.expect('crowd', 10);
    expect(air.press('crowd', 10 - EARLY - 0.2)).toBe('spare');
    expect(air.wanted(10)).toBe('crowd');
  });
});

/** Plays a whole show; `press` says which button in which pause. */
function show(
  seed: string,
  player: {
    answer?: number;
    press?: (cue: Cue) => string | undefined;
    red?: boolean;
  },
) {
  const { ctx, bodies } = testContext(seed);
  const session = new RadioSession(ctx);
  let seconds = 0,
    pressed = '',
    done = '';
  const texts: string[] = [];
  const goals = new Set<string>();
  for (let i = 0; i < 20; i += 1) session.whileCard(0.1);
  expect(session.ownsCamera).toBe(true);
  while (!session.result() && seconds < 600) {
    session.update(1 / 20);
    seconds += 1 / 20;
    const hud = session.hud();
    expect(hud.goal === undefined || hud.goal.length < 64).toBe(true);
    if (hud.goal) goals.add(hud.goal);
    const air = hud.story!.air!;
    if (air.line) texts.push(air.line.text);
    const [, on, , , , cue] = air.state.split(' ');
    const key = `${air.line?.id}`;
    if (air.calls && player.answer !== undefined) {
      ctx.input.down('Digit2');
      ctx.input.up('Digit2');
    }
    if (air.answers && player.answer !== undefined) {
      const code = `Digit${player.answer + 1}`;
      ctx.input.down(code);
      ctx.input.up(code);
    }
    if (cue && cue !== '-' && pressed !== key) {
      pressed = key;
      const what = player.press?.(cue as Cue);
      if (what) session.act(`cue:${what}`);
    }
    if (player.red && on === 'air' && done.length < 2) {
      done += 'x';
      session.act('red');
    }
  }
  const result = session.result();
  session.dispose();
  expect(bodies()).toBe(0);
  expect(ctx.scene.children).toHaveLength(0);
  return { result, seconds, texts: [...new Set(texts)], goals: [...goals] };
}

describe('the show', () => {
  test('the cabin stands far from every place of prayer', () => {
    const { at } = placeOf(data);
    expect(isPrayerPlace(at[0], at[2], 8)).toBe(false);
  });

  test('a good host has the whole lawn; the mission is done', () => {
    const before = useConductStore.getState().progress.bombs;
    const { result, seconds, texts, goals } = show('good', {
      answer: 0,
      press: (c) => c,
    });
    expect(result?.score.stars).toBe(3);
    expect(result?.score.hits).toBeGreaterThan(12);
    expect(seconds).toBeGreaterThan(120);
    expect(badTexts(texts)).toEqual([]);
    expect(goals.length).toBeGreaterThan(6);
    expect(useConductStore.getState().progress.bombs).toBeGreaterThan(before);
  });

  test('somebody who does nothing at all still comes to the end', () => {
    const { result } = show('asleep', {});
    expect(result?.score.stars).toBe(1);
    expect(result?.score.hits).toBe(0);
  });

  test('the red button on air: one notice, and the show goes on', () => {
    const before = useConductStore.getState().notices;
    const { result } = show('red', { answer: 1, red: true });
    expect(result).toBeDefined();
    expect(useConductStore.getState().notices).toBe(before + 1);
  });
});

test('behind the Esc menu the buttons of the studio do nothing', () => {
  const { ctx } = testContext('menu');
  const session = new RadioSession(ctx);
  const air = () => session.hud().story!.air!;
  const cue = () => air().state.split(' ')[5];
  session.whileCard(0.1);
  const until = (there: () => boolean) => {
    for (let i = 0; i < 4000 && !there(); i += 1) session.update(1 / 20);
    expect(there()).toBe(true);
  };
  until(() => cue() !== undefined && cue() !== '-');
  const { notices } = useConductStore.getState();
  const wanted = cue()!,
    before = air().state;
  session.whileCard(0.1);
  session.act(`cue:${wanted}`);
  session.act('red');
  session.act('red');
  expect(air().state).toBe(before);
  expect(useConductStore.getState().notices).toBe(notices);
  // And after it they work again.
  session.update(1 / 20);
  session.act(`cue:${wanted}`);
  expect(air().state).not.toBe(before);
  session.dispose();
});
