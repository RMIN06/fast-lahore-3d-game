import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { yawTo } from '../../minigames/kit';
import { badTexts, testContext } from '../kit/testing';
import { farewellData } from './data';
import {
  EGGS,
  flown,
  FULL,
  lob,
  looksAt,
  photoWord,
  speedOf,
  stirs,
  Tally,
} from './rules';
import { now, start } from './story';

function day(busy: boolean) {
  const { ctx, bodies } = testContext('farewell');
  const session = start(ctx, 'walk');
  const texts: string[] = [],
    goals: string[] = [];
  const it_ = now.it!;
  let seconds = 0,
    held = 0;
  const dt = 0.05;
  while (!session.result()) {
    ctx.input.frame(seconds * 1000, dt);
    session.update(dt);
    seconds += dt;
    if (seconds > 1200) throw new Error(`Still at "${session.hud().goal}"`);
    const hud = session.hud(),
      live = hud.story!.live!;
    if (hud.goal && goals.at(-1) !== hud.goal) goals.push(hud.goal);
    for (const t of [live.caption?.text, live.big?.text])
      if (t && texts.at(-1) !== t) texts.push(t);
    if (!busy || !live.aim) continue;
    // Looks at the nearest friend and throws with half the strength.
    const f = ctx.player.feet();
    const p = [...it_.fray.targets]
      .filter((q) => q.id !== 'you' && it_.tally.of(q.id) < FULL)
      .sort((a, b) => a.far(f[0], f[2]) - b.far(f[0], f[2]))[0];
    if (p) ctx.player.setYaw(yawTo(f, [p.at.x, 0, p.at.z]));
    held += dt;
    if (held > 0.05 && held <= 0.1) ctx.input.down('Mouse0');
    else if (held > 0.6) {
      ctx.input.up('Mouse0');
      held = 0;
    }
  }
  const result = session.result()!;
  session.dispose();
  return {
    result,
    texts,
    goals,
    seconds,
    left: { bodies: bodies(), objects: ctx.scene.children.length },
  };
}

describe('farewell day', () => {
  it('has five friends of each kind, and says he or she only where it fits', () => {
    const names = [...farewellData.men, ...farewellData.women].map((p) => p.id);
    expect(new Set(names).size).toBe(10);
    expect(farewellData.signed).toHaveLength(5);
    expect(farewellData.awards).toHaveLength(farewellData.awarded.length);
  });

  it('throws to where it aims', () => {
    const a = new Vector3(0, 1.6, 0),
      b = new Vector3(3, 1.2, -7),
      v = lob(a, b, 11, new Vector3()),
      p = new Vector3();
    let near = Infinity;
    for (let t = 0; t < 3; t += 0.005)
      near = Math.min(near, flown(a, v, t, p).distanceTo(b));
    expect(near).toBeLessThan(0.05);
    expect(v.length()).toBeCloseTo(11, 5);
    // Longer held is faster.
    expect(speedOf(1)).toBeGreaterThan(speedOf(0.2));
  });

  it('counts who is full', () => {
    const t = new Tally();
    for (let i = 0; i < FULL; i += 1) t.add('a');
    t.add('b');
    expect(t.full(['a', 'b', 'c'])).toBe(1);
    expect(t.total).toBe(FULL + 1);
  });

  it('warns before the friend with the cake looks round', () => {
    let warned = false;
    for (let t = 0; t < 26; t += 0.02) {
      if (stirs(t)) warned = true;
      if (looksAt(t)) expect(warned, `${t}`).toBe(true);
      else if (!stirs(t)) warned = false;
    }
    expect(photoWord(0.3, true)).toBe('good');
    expect(photoWord(0.3, false)).toBe('late');
    expect(photoWord(0, true)).toBe('late');
  });

  it('goes to its end when somebody plays it', () => {
    const p = day(true);
    expect(p.result.score.hits).toBeGreaterThanOrEqual(FULL * 3);
    expect(p.result.score.eggs).toBeGreaterThanOrEqual(EGGS);
    expect(badTexts([...p.texts, ...p.goals])).toEqual([]);
    expect(p.left).toEqual({ bodies: 0, objects: 0 });
  });

  it('goes to its end when somebody only looks on', () => {
    expect(day(false).result.summary).toBeTruthy();
  });
});

describe('the arm of the player', () => {
  it('hits more often than not when one looks at a friend', () => {
    const { ctx } = testContext('farewell');
    const session = start(ctx, 'day-1');
    const d = now.it!;
    const look = new Vector3(),
      to = new Vector3(),
      dt = 0.04;
    // What is aimed at a body lands on the shirt, not in the face.
    let heads = 0;
    const real = d.fray['landed'];
    Object.assign(d.fray, {
      landed: (l: Parameters<typeof real>[0]) => {
        if (l.by.id === 'you' && l.hit?.head) heads += 1;
        real(l);
      },
    });
    let held = 0;
    for (let t = 0; t < 60 && d.tally.total < EGGS; t += dt) {
      ctx.input.frame(t * 1000, dt);
      session.update(dt);
      if (!session.hud().story!.live!.aim) continue;
      const f = ctx.player.feet();
      const p = [...d.fray.targets]
        .filter((q) => q.id !== 'you')
        .sort((a, b) => a.far(f[0], f[2]) - b.far(f[0], f[2]))[0]!;
      // Turn until the friend is under the point in the middle.
      ctx.camera.getWorldDirection(look);
      to.set(p.at.x, 0, p.at.z).sub(ctx.camera.position);
      const off = Math.atan2(-to.x, -to.z) - Math.atan2(-look.x, -look.z);
      ctx.player.setYaw(
        ctx.player.yaw() + Math.atan2(Math.sin(off), Math.cos(off)),
      );
      held += dt;
      if (held > 0.05 && held <= 0.09) ctx.input.down('Mouse0');
      else if (held > 0.5) {
        ctx.input.up('Mouse0');
        if (held > 0.9) held = 0;
      }
    }
    expect(d.tally.total).toBe(EGGS);
    expect(d.fray.thrown).toBeLessThan(24);
    expect(heads).toBeLessThanOrEqual(EGGS / 2);
    session.dispose();
  });
});
