import { afterEach, describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import type { Object3D } from 'three';
import { yawTo } from '../../minigames/kit';
import type { MiniGameContext } from '../../minigames/types';
import { useConductStore } from '../../state/conduct-store';
import { badTexts, testContext } from '../kit/testing';
import { rumourData } from './data';
import { Case, choose, NOTICE_AT } from './rules';
import { now, start } from './story';

const ids = rumourData.rumours.map((r) => r.id);

/**
 * Can one point at the added thing? The part of the looks round its middle that
 * find it, from the best of four sides.
 */
function pointable(
  scene: Object3D,
  middle: Vector3,
  at: Vector3,
  right: string,
  under: (camera: PerspectiveCamera) => string | undefined,
): number {
  scene.updateMatrixWorld(true);
  const camera = new PerspectiveCamera(60, 16 / 9, 0.05, 200);
  const look = (yaw: number, pitch: number) => {
    camera.lookAt(middle);
    camera.rotateY(yaw);
    camera.rotateX(pitch);
    camera.updateMatrixWorld(true);
    return under(camera);
  };
  let best = 0,
    straight = false;
  for (const [x, z] of [
    [0, 6.2],
    [5, 2],
    [-5, 2],
    [0, -7],
  ] as const) {
    camera.position.set(at.x + x, at.y + 1.65, at.z + z);
    straight ||= look(0, 0) === right;
    let found = 0;
    for (let i = -4; i <= 4; i += 1)
      for (let j = -4; j <= 4; j += 1)
        if (look(i * 0.03, j * 0.03) === right) found += 1;
    best = Math.max(best, found / 81);
  }
  // Small things far away: straight at them is enough, one can walk nearer.
  return straight ? Math.max(best, 0.06) : best;
}

/** Plays by hand without a screen: runs after the whisper, clicks as told. */
function play(
  mode: string,
  click: (right: string, all: string[], tries: number) => string,
  run = true,
) {
  const { ctx, bodies } = testContext(mode);
  const session = start(ctx, mode);
  const texts: string[] = [],
    goals: string[] = [];
  const it_ = now.it!;
  let seconds = 0,
    tries = 0,
    level = 0;
  const under = it_.set.under.bind(it_.set);
  const found: { id: string; share: number }[] = [];
  // Without a picture nothing is under the point: the player says what it is.
  it_.set.under = () => {
    const { case_ } = it_;
    if (case_.level !== level) [level, tries] = [case_.level, 0];
    const id = case_.telling.add;
    const at = (it_ as unknown as { kit: { at: Vector3 } }).kit.at;
    ctx.scene.updateMatrixWorld(true);
    // Once a telling, as soon as its picture has come to the new place.
    if (
      found.length < level &&
      it_.set.middle(id, new Vector3()).distanceTo(at) < 12
    ) {
      found.push({
        id,
        share: pointable(
          ctx.scene,
          it_.set.middle(id, new Vector3()),
          at,
          id,
          under,
        ),
      });
    }
    return click(case_.telling.add, case_.shown(), tries);
  };
  (it_.s as { drawn: boolean }).drawn = false;
  const press = (ctx_: MiniGameContext, code: string) => {
    ctx_.input.down(code);
    ctx_.input.up(code);
  };
  const dt = 0.05;
  while (!session.result()) {
    ctx.input.frame(seconds * 1000, dt);
    session.update(dt);
    seconds += dt;
    if (seconds > 900)
      throw new Error(`Still at "${session.hud().goal}": ${texts.at(-1)}`);
    const hud = session.hud(),
      live = hud.story!.live!;
    if (hud.goal && goals.at(-1) !== hud.goal) goals.push(hud.goal);
    for (const t of [live.caption?.text, live.big?.text, live.over])
      if (t && texts.at(-1) !== t) texts.push(t);
    if (live.way && run) {
      // Straight to it, as fast as one runs.
      const to = target(it_);
      if (to) {
        const f = ctx.player.feet();
        const far = Math.hypot(to.x - f[0], to.z - f[2]);
        const step = Math.min(1, (6.2 * dt) / Math.max(far, 0.01));
        ctx.player.teleport([
          f[0] + (to.x - f[0]) * step,
          0,
          f[2] + (to.z - f[2]) * step,
        ]);
        ctx.player.setYaw(yawTo(f, [to.x, 0, to.z]));
      }
      if (live.aim?.on) press(ctx, 'KeyE');
    }
    if (hud.goal?.startsWith('Walk round')) {
      tries += 1;
      press(ctx, 'Mouse0');
    }
  }
  const result = session.result()!;
  session.dispose();
  return {
    result,
    texts,
    goals,
    found,
    seconds,
    left: { bodies: bodies(), objects: ctx.scene.children.length },
  };
}
const target = (it_: NonNullable<typeof now.it>): Vector3 | undefined => {
  const runner = it_.person(it_.rumour.starter);
  return it_.running ? runner.at : it_.whisperAt;
};

afterEach(() => useConductStore.setState({ notices: 0 }));

describe('campus rumours', () => {
  it('adds exactly one new thing in every telling', () => {
    for (const r of rumourData.rumours) {
      const c = new Case(r);
      let before = new Set(c.shown());
      for (let i = 0; i < 3; i += 1) {
        const { add } = c.next();
        const after = new Set(c.shown());
        const fresh = [...after].filter((id) => !before.has(id));
        // The first one was there already, only small.
        expect(fresh, `${r.id} ${i + 1}`).toEqual(i === 0 ? [] : [add]);
        expect(after.has(add), `${r.id}: ${add}`).toBe(true);
        before = after;
      }
    }
  });

  it('gives one notice, for the second wrong thing, and none again', () => {
    const c = new Case(rumourData.rumours[0]!);
    c.next();
    const wrong = c.shown().filter((id) => id !== c.telling.add);
    const all = wrong.map((id) => c.accuse(id)!.notice);
    expect(all.filter(Boolean)).toHaveLength(1);
    expect(all[NOTICE_AT - 1]).toBe(true);
    // The same thing twice costs nothing.
    expect(c.accuse(wrong[0]!)).toBeUndefined();
    expect(c.hint).toBe(true);
    expect(c.accuse(c.telling.add)!.verdict).toBe('right');
  });

  it('never tells the same rumour twice in a row', () => {
    for (let day = 0; day < 12; day += 1)
      for (const old of [false, true])
        for (const last of ids)
          expect(ids[choose(ids, day, last, old, () => 0.99)]).not.toBe(last);
  });

  it.each(ids)('%s: can be played to the end', (id) => {
    const p = play(id, (right) => right);
    expect(p.result.score.wrong ?? 0).toBe(0);
    expect(badTexts([...p.texts, ...p.goals])).toEqual([]);
    expect(p.found).toHaveLength(3);
    for (const f of p.found)
      expect(f.share, `${f.id}: hard to point at`).toBeGreaterThan(0.05);
    expect(p.seconds).toBeLessThan(420);
    expect(p.left).toEqual({ bodies: 0, objects: 0 });
    expect(useConductStore.getState().notices).toBe(0);
  });

  it('ends also for somebody who never runs and tries everything', () => {
    const p = play(
      'cat',
      (right, all, n) => [...all.filter((x) => x !== right), right][n] ?? right,
      false,
    );
    expect(p.result.summary).toBeTruthy();
    expect(useConductStore.getState().notices).toBe(1);
  });
});
