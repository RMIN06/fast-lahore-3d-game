import {
  BoxGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { Scene } from 'three';
import { knockAt, newMoment } from '../../systems/bodies/knock';
import type { KnockPlan } from '../../systems/bodies/knock';
import type { Athlete } from '../../minigames/sports/athlete';
import { SHOT_LACES } from '../../minigames/sports/motion-futsal';
import type { MotionInput } from '../../realism/people-motion';
import type { CharacterRig } from '../../world/character-mesh';

// Dev only: what else happens to the person of moves.ts (steps, a push, a ball to reach).

export const extra: {
  ground: (x: number, z: number) => number;
  rig?: (rig: CharacterRig, input: MotionInput, t: number, dt: number) => void;
  athlete?: (who: Athlete, t: number, dt: number) => void;
} = { ground: () => 0 };

/**
 * steps      stairs of 0.15 x 0.3 m from 1.5 m on
 * knock=vx,vz,at   pushed at that second
 * hand       the right hand goes to a rail
 * sit=from,to   sits on a chair between these seconds
 * hop=from   jumps at that second, as high as the player
 * act=name,from   greets or does something else from that second on (act=social.waveNear,1)
 */
export function prepare(
  scene: Scene,
  params: URLSearchParams,
  who: CharacterRig | Athlete,
): void {
  if (params.has('steps')) {
    const tread = 0.3,
      rise = 0.15,
      from = 1.5;
    const top = (z: number) =>
      Math.max(0, Math.min(12, Math.floor((-z - from) / tread) + 1)) * rise;
    for (let i = 0; i < 12; i += 1) {
      const h = (i + 1) * rise;
      const box = new Mesh(
        new BoxGeometry(1.6, h, tread),
        new MeshStandardMaterial({ color: i % 2 ? 0x8d8478 : 0x7f776c }),
      );
      box.position.set(0, h / 2, -from - (i + 0.5) * tread);
      box.receiveShadow = true;
      scene.add(box);
    }
    // The body goes up like on a ramp, as the walking map does.
    extra.ground = (_x, z) =>
      Math.max(0, Math.min(12, (-z - from) / tread + 0.5)) * rise;
    if ('group' in who) who.ground = (_x, z) => top(z);
  }
  const [vx, vz, at] = params.get('knock')?.split(',').map(Number) ?? [];
  if (vx !== undefined && 'group' in who) {
    let plan: KnockPlan | undefined;
    const m = newMoment();
    let since = 0;
    extra.rig = (rig, input, t, dt) => {
      if (!plan && t >= at!) plan = rig.knock({ vx, vz: vz! });
      if (!plan) return;
      knockAt(plan, (since += dt), m);
      rig.group.position.x += m.x;
      rig.group.position.z += m.z;
      input.state = 'idle';
    };
  }
  if ('steps' in who && !('group' in who)) {
    // strike=x,z,at,in  shove=vx,vz,at  hand
    const ball = new Mesh(
      new SphereGeometry(0.105),
      new MeshStandardMaterial({ color: 0xeeeeee }),
    );
    const [bx, bz, from, within] =
      params.get('strike')?.split(',').map(Number) ?? [];
    const [sx, sz, when] = params.get('shove')?.split(',').map(Number) ?? [];
    let hit = Infinity,
      shoved = false;
    if (bx !== undefined) {
      ball.position.set(bx, 0.105, bz!);
      scene.add(ball);
    }
    const rail = new Vector3();
    extra.athlete = (a, t, dt) => {
      if (bx !== undefined && hit === Infinity && t >= from!) {
        hit = t + within!;
        a.strike(SHOT_LACES, within!, ball.position);
      }
      if (t > hit) ball.position.z -= 9 * dt;
      if (sx !== undefined && !shoved && t >= when!) {
        shoved = true;
        a.shove(sx, sz!);
      }
      if (params.has('hand') && t > 1.2 && t < 2.2)
        a.reachFor('handR', a.world(rail.set(0.3, 1.4, -0.45), rail));
    };
  }
  const jumps = params.get('hop');
  if (jumps && 'group' in who)
    extra.rig = (rig, input, t) => {
      const a = t - Number(jumps);
      const y = a > 0 ? 3.6 * a - 4.905 * a * a : 0;
      if (y <= 0) return;
      rig.group.position.y = y;
      if (a > 0.12) input.state = 'jump';
    };
  const [down, up] = params.get('sit')?.split(',').map(Number) ?? [];
  const [act, begin] = params.get('act')?.split(',') ?? [];
  if ((down !== undefined || act) && 'group' in who)
    extra.rig = (_rig, input, t) => {
      input.seat = 0.45;
      if (down !== undefined && t > down && t < up!) input.state = 'sit';
      if (act && t > Number(begin)) input.act = act as MotionInput['act'];
    };
  if (params.has('hand') && 'group' in who) {
    const place = new Vector3();
    extra.rig = (rig, _input, t) => {
      if (t < 1.2 || t > 2.2) return;
      place
        .set(0.35, 1.25, -0.4)
        .applyAxisAngle(new Vector3(0, 1, 0), rig.group.rotation.y)
        .add(rig.group.position);
      rig.reachFor('r', place);
    };
  }
}
