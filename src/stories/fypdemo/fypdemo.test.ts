import { Raycaster, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { badTexts, testContext } from '../kit/testing';
import { fypData } from './data';
import { Robot } from './robot';
import { Knob, legAt, pointsOf, Push, Screw, STOPS, Tape, TIME } from './rules';
import { ProjectDemo } from './story';

const data = fypData();
const MODES = ['chai', 'bus', 'plant'] as const;

/** Plays with a mouse that points where the robot says. */
function play(mode: string, repairs: number, answer = 0) {
  const { ctx, bodies } = testContext(`demo:${mode}`);
  const demo = new ProjectDemo(ctx, mode);
  const robot = new Robot(demo, repairs);
  const caster = new Raycaster();
  const eye = new Vector3();
  const texts: string[] = [];
  const acts: string[] = [];
  let down = false,
    seconds = 0;
  const dt = 1 / 30;
  while (!demo.result()) {
    seconds += dt;
    if (seconds > 240) throw new Error(`Still at ${demo.act_} after 240 s`);
    const m = robot.next(dt);
    if (m) {
      ctx.camera.updateMatrixWorld();
      eye.setFromMatrixPosition(ctx.camera.matrixWorld);
      caster.set(eye, m.at.clone().sub(eye).normalize());
      if (down) demo.move(caster.ray);
      else demo.press(caster.ray);
      down = true;
    } else if (down) {
      demo.release();
      down = false;
    }
    if (demo.act_ === 'ask') demo.choose(answer);
    demo.update(dt);
    const hud = demo.hud();
    if (demo.act_ === 'work' && !demo.grabbed) {
      const { first, parts } = demo.machine;
      const arrows = parts.filter((p) => p.tag.visible);
      // The arrows show what is next, and nobody asks for what is repaired.
      if (demo.on && demo.fixed < 5)
        expect([first.visible, arrows.length]).toEqual([true, 0]);
      for (const p of parts)
        if (p.done) expect(hud.goal).not.toContain(p.job.fault);
    }
    if (acts.at(-1) !== demo.act_) acts.push(demo.act_);
    for (const t of [
      hud.goal,
      hud.classroom?.toast?.text,
      ...(hud.classroom?.captions.map((c) => c.text) ?? []),
    ])
      if (t && !texts.includes(t)) texts.push(t);
  }
  const result = demo.result()!;
  demo.dispose();
  return {
    result,
    texts,
    acts,
    seconds,
    bodies: bodies(),
    left: ctx.scene.children.length,
  };
}

describe('the hands', () => {
  test('a screw needs circles to the right and slips to the left', () => {
    const s = new Screw();
    let teeth = 0;
    const turn = (n: number, way: number) => {
      for (let i = 0; i <= n * 20; i += 1) {
        const a = (way * i * Math.PI) / 10;
        teeth += s.drag(Math.cos(a) * 0.05, Math.sin(a) * 0.05);
      }
      s.release();
    };
    turn(1, -1);
    expect(s.share).toBeCloseTo(0.4, 1);
    expect(teeth).toBeGreaterThan(8);
    turn(1, 1);
    expect(s.share).toBeLessThan(0.35);
    turn(2.1, -1);
    expect(s.done).toBe(true);
  });
  test('a knob is right near its mark only, from both sides', () => {
    for (const off of [2.6, -2.6]) {
      const k = new Knob(off);
      expect(k.release()).toBe(false);
      for (let a = 0; Math.abs(a) < Math.abs(off); a -= Math.sign(off) * 0.05)
        k.drag(Math.cos(a), Math.sin(a));
      expect(k.release()).toBe(true);
    }
  });
  test('a lid wants neither too little nor too much', () => {
    for (const [seconds, right] of [
      [0.3, false],
      [0.8, true],
      [1.4, false],
    ] as const) {
      const p = new Push();
      p.press();
      for (let t = 0; t < seconds; t += 0.02) p.update(0.02);
      expect(p.release()).toBe(right);
    }
  });
  test('tape follows the crack and does not jump', () => {
    const t = new Tape();
    expect(t.drag(0.9, 0)).toBe(false);
    expect(t.drag(0.2, 0.2)).toBe(false);
    for (let k = 0.1; k <= 1.01; k += 0.1) t.drag(k, 0.01);
    expect(t.done).toBe(true);
  });
});

test('the judges stop three times and come nearer', () => {
  let last = -1;
  for (let t = 0; t < 90; t += 0.25) {
    const { leg, k } = legAt(t);
    expect(leg).toBeGreaterThanOrEqual(last);
    expect(k).toBeGreaterThanOrEqual(0);
    expect(k).toBeLessThanOrEqual(1);
    last = leg;
  }
  expect(legAt(TIME + 1)).toEqual({ leg: 3, k: 1, stands: true });
  expect(STOPS.at(-1)!.at).toBe(TIME);
});

test('every ending can be reached', () => {
  const got = new Set<string>();
  for (let r = 0; r <= 5; r += 1)
    for (const a of [0, 1, 2])
      for (const s of [0, 1])
        got.add(data.endings.find((e) => pointsOf(r, a, s) >= e.from)!.title);
  expect(got.size).toBe(data.endings.length);
});

describe.each(MODES)('%s', (mode) => {
  test('repaired in time it works', () => {
    const p = play(mode, 5);
    expect(p.result.score).toMatchObject({ repaired: 5, sparks: 0 });
    expect(p.acts).toEqual([
      'work',
      'greet',
      'show',
      'faces',
      'ask',
      'reply',
      'over',
    ]);
    expect(p.texts).toContain('It works!');
    expect(p.seconds).toBeLessThan(90);
    expect(badTexts(p.texts)).toEqual([]);
    expect([p.bodies, p.left]).toEqual([0, 0]);
  });
  test('without any repair it goes wrong, and still ends', () => {
    const p = play(mode, 0, 2);
    expect(p.result.score.repaired).toBe(0);
    expect(p.texts).toContain('Oh no…');
    expect(badTexts(p.texts)).toEqual([]);
    expect([p.bodies, p.left]).toEqual([0, 0]);
  });
});

test('the show waits behind the Esc menu, and you are there again after it', () => {
  const { ctx } = testContext('demo:pause');
  const demo = new ProjectDemo(ctx, 'chai');
  const you = ctx.scene.getObjectByName('film-set')!;
  const shown = () => {
    let n = 0;
    you.traverseVisible(() => (n += 1));
    return n;
  };
  for (let t = 0; t < 120 && demo.act_ !== 'show'; t += 1 / 30)
    demo.update(1 / 30);
  demo.update(1 / 30);
  expect(demo.act_).toBe('show');
  const before = shown();
  for (let t = 0; t < 30; t += 1 / 30) demo.whileCard(1 / 30);
  demo.update(1 / 30);
  expect(demo.act_).toBe('show');
  expect(shown()).toBeGreaterThanOrEqual(before);
  let left = 0;
  for (; left < 30 && demo.act_ === 'show'; left += 1 / 30) demo.update(1 / 30);
  expect(left).toBeGreaterThan(9);
  demo.dispose();
});

test('a hand on a wire with power: a spark, lost time, nothing repaired', () => {
  const { ctx } = testContext('spark');
  const demo = new ProjectDemo(ctx, 'chai');
  demo.update(0.03);
  const before = demo.judges.t;
  const eye = new Vector3().setFromMatrixPosition(ctx.camera.matrixWorld);
  const part = demo.machine.parts[2]!;
  const at = demo.machine.group.localToWorld(part.at.clone());
  demo.press(new Raycaster(eye, at.sub(eye).normalize()).ray);
  expect(demo.sparksMade).toBe(1);
  expect(demo.grabbed).toBeUndefined();
  expect(demo.fixed).toBe(0);
  expect(demo.judges.t - before).toBeGreaterThan(5);
  demo.dispose();
});
