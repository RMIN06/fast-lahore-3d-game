import {
  CanvasTexture,
  Group,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { Activity, MotionInput } from '../../realism/people-motion';
import { CharacterRig } from '../../world/character-mesh';
import { NpcGeometryCache, npcLook } from '../../world/npc-meshes';
import type { Vec3 } from '../../minigames/types';
import { seatAt, seatMissing } from '../../state/seats';
import type { Under } from '../../systems/seats';
import { clearNear, groundAt } from './ground';
import type { PersonInfo } from './schema';
import { coveredLook } from '../covered';

// The people of a story. Where they are and what they do is plain data (tests
// run it without a screen); the bodies are the invented people of the game.

const WALK = 1.35,
  HURRY = 2.7;
/** How far apart the marks of the player's way are (m). */
const TRAIL_STEP = 0.4;
const NAME_FAR = 11;

export class Actor {
  position: Vec3 = [0, 0, 0];
  yaw = 0;
  sitting = false;
  /** What they sit on, looked up when they sit down. */
  under?: Under | undefined;
  private sat = false;
  activity: Activity = 'none';
  /** Somebody or something to look at; walking people look ahead. */
  face?: Vec3 | undefined;
  /** Has something to say: a small mark by the name. */
  calls = false;
  hidden = false;
  /** One of many: no name over the head. */
  nameless = false;
  /** Sits behind a window: a smaller bubble, in front of the frame. */
  behind = false;
  /** Is seen through a window: the bubble lies over its frame, as large as ever. */
  through = false;
  /** Said into the round, in a bubble over the head, for so many seconds. */
  says?: { text: string; left: number } | undefined;
  /** Somebody nearer in the same direction is speaking: the remark waits. */
  waits = false;
  /** Follows the player at this place in the row (0 first). */
  follows?: number | undefined;
  pace = WALK;
  private way: Vec3[] = [];
  readonly motion: MotionInput = { state: 'idle', distance: 0, dt: 0 };
  rig?: CharacterRig;
  tag?: NameTag;
  bubble?: Bubble | undefined;

  constructor(readonly info: PersonInfo) {}

  /** A short remark nobody has to answer. */
  remark(text: string, seconds = 4.5): void {
    this.says = { text, left: seconds };
  }

  get walking() {
    return this.way.length > 0;
  }
  put(position: Vec3, yaw: number, sitting = false): this {
    this.position = [...position];
    this.yaw = yaw;
    this.sitting = sitting;
    this.sat = false;
    this.under = undefined;
    this.way = [];
    this.face = undefined;
    return this;
  }
  walk(...points: Vec3[]): void {
    this.sitting = false;
    this.way = points.map((p) => [...p]);
  }
  stop(): void {
    this.way = [];
  }

  step(dt: number, trail: readonly Vec3[], feet: Vec3): void {
    let moved = 0;
    if (this.says && !this.waits && (this.says.left -= dt) <= 0)
      this.says = undefined;
    if (this.follows !== undefined) this.follow(trail, feet);
    const next = this.way[0];
    if (next) {
      const dx = next[0] - this.position[0],
        dz = next[2] - this.position[2];
      const d = Math.hypot(dx, dz);
      moved = Math.min(d, this.pace * dt);
      if (d > 1e-4) {
        this.position[0] += (dx / d) * moved;
        this.position[2] += (dz / d) * moved;
        // Height changes evenly on the way: stairs and kerbs.
        this.position[1] += (next[1] - this.position[1]) * (moved / d);
        this.turn(Math.atan2(-dx, -dz), dt);
      }
      if (d - moved < 0.05) this.way.shift();
    } else if (this.face && !this.sitting) {
      const dx = this.face[0] - this.position[0],
        dz = this.face[2] - this.position[2];
      if (Math.hypot(dx, dz) > 0.2) this.turn(Math.atan2(-dx, -dz), dt * 0.6);
    }
    if (this.sitting !== this.sat) {
      this.sat = this.sitting;
      this.under = this.sitting ? seatAt([...this.position]) : undefined;
    }
    const m = this.motion;
    m.seat = this.under?.height;
    m.distance = moved;
    m.dt = dt;
    m.activity = this.activity;
    m.state = this.sitting
      ? 'sit'
      : moved > 1e-5
        ? this.pace > 2.2
          ? 'run'
          : 'walk'
        : 'idle';
  }

  private turn(to: number, dt: number) {
    const diff = Math.atan2(Math.sin(to - this.yaw), Math.cos(to - this.yaw));
    this.yaw += diff * Math.min(1, dt * 7);
  }

  /** Walk where the player walked: no wall was in the way there. */
  private follow(trail: readonly Vec3[], feet: Vec3) {
    const row = this.follows!;
    const gap = 1.5 + row * 0.75;
    const away = Math.hypot(
      feet[0] - this.position[0],
      feet[2] - this.position[2],
    );
    if (away > 30) {
      const at = clearNear(feet, { from: 1.4, to: 5 });
      if (at) this.put(at, this.yaw);
      return;
    }
    this.pace = away > 6 ? HURRY : away > 3.6 ? 1.9 : WALK;
    if (away < gap + 0.5) {
      this.way = [];
      this.face = feet;
      return;
    }
    const goal = trail[trail.length - 1 - Math.ceil(gap / TRAIL_STEP)];
    if (!goal) return;
    // The way from the mark nearest to them on.
    let near = 0,
      best = Infinity;
    for (let i = 0; i < trail.length; i += 1) {
      const d = Math.hypot(
        trail[i]![0] - this.position[0],
        trail[i]![2] - this.position[2],
      );
      if (d <= best) [best, near] = [d, i];
    }
    const mark =
      trail[Math.min(near + 2, trail.length - 1 - Math.ceil(gap / TRAIL_STEP))];
    if (mark) this.way = [mark];
  }
}

/** The name over somebody's head. */
class NameTag {
  readonly sprite: Sprite;
  private readonly texture: CanvasTexture;
  private readonly canvas = document.createElement('canvas');
  private shown = '';

  constructor(private readonly name: string) {
    this.canvas.width = 256;
    this.canvas.height = 64;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.sprite = new Sprite(
      new SpriteMaterial({
        map: this.texture,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      }),
    );
    this.sprite.scale.set(0.72, 0.18, 1);
    this.sprite.name = 'name-tag';
  }

  draw(calls: boolean) {
    const key = `${this.name}|${calls}`;
    if (key === this.shown) return;
    this.shown = key;
    const g = this.canvas.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, 256, 64);
    g.font = '600 30px Bahnschrift, "Arial Narrow", sans-serif';
    const w = Math.min(248, g.measureText(this.name).width + (calls ? 64 : 30));
    g.beginPath();
    g.roundRect(128 - w / 2, 9, w, 46, 12);
    g.fillStyle = 'rgba(12,17,48,.84)';
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = calls ? '#ffc978' : 'rgba(243,238,228,.35)';
    g.stroke();
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.fillStyle = '#f3eee4';
    g.fillText(this.name, 128 - (calls ? 14 : 0), 33, 226);
    if (calls) {
      g.fillStyle = '#ffc978';
      for (let i = 0; i < 3; i += 1) {
        g.beginPath();
        g.arc(128 + w / 2 - 34 + i * 10, 34, 3.4, 0, 7);
        g.fill();
      }
    }
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.sprite.removeFromParent();
    this.sprite.material.dispose();
    this.texture.dispose();
  }
}

/** A remark over somebody's head. */
class Bubble {
  readonly sprite: Sprite;
  private readonly texture: CanvasTexture;

  constructor(readonly text: string) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const g = canvas.getContext('2d');
    let bottom = 256;
    if (g) {
      g.font = '500 32px "Segoe UI", system-ui, sans-serif';
      const rows: string[] = [];
      for (const word of text.split(' ')) {
        const longer = rows.length ? `${rows.at(-1)} ${word}` : word;
        if (rows.length && g.measureText(longer).width <= 440)
          rows[rows.length - 1] = longer;
        else rows.push(word);
      }
      const w = Math.max(...rows.map((r) => g.measureText(r).width)) + 52,
        h = rows.length * 40 + 30;
      bottom = h + 20;
      g.fillStyle = '#fbf7ee';
      g.beginPath();
      g.roundRect(256 - w / 2, 2, w, h, 22);
      g.moveTo(240, h);
      g.lineTo(256, h + 18);
      g.lineTo(276, h);
      g.fill();
      g.fillStyle = '#1d2446';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      rows.forEach((r, i) => g.fillText(r, 256, 38 + i * 40));
    }
    this.texture = new CanvasTexture(canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.sprite = new Sprite(
      new SpriteMaterial({
        map: this.texture,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        fog: false,
      }),
    );
    // The tip of the bubble is the point it hangs on.
    this.sprite.center.set(0.5, 1 - bottom / 256);
    this.sprite.scale.set(1.7, 0.85, 1);
    this.sprite.renderOrder = 2;
    this.sprite.name = 'remark';
  }
  dispose() {
    this.sprite.removeFromParent();
    this.sprite.material.dispose();
    this.texture.dispose();
  }
}

export class Cast {
  readonly actors: Actor[] = [];
  readonly trail: Vec3[] = [];
  private readonly cache = new NpcGeometryCache();
  private readonly eyes = new Vector3();
  /** Everybody keeps their looks for the whole story. */
  private readonly looks = new Map<string, ReturnType<typeof npcLook>>();
  /** Names over the heads; off while a photo is taken. */
  names = true;
  /** Nearer than this they look the player in the eyes (m). */
  meets = 5;
  readonly group = new Group();

  /** Without `bodies` (tests) nobody is drawn. */
  constructor(private readonly bodies: boolean) {
    this.group.name = 'npc:story-cast'; // rain does not take people for a roof
  }

  /** `wears`: how this one looks; otherwise somebody nobody else looks like. */
  add(info: PersonInfo, wears?: ReturnType<typeof npcLook>): Actor {
    const old = this.get(info.id);
    if (old) return old;
    const actor = new Actor(info);
    this.actors.push(actor);
    if (this.bodies) {
      const { body, look, key } = coveredLook(wears ?? this.lookOf(info));
      actor.rig = new CharacterRig(body, look, this.cache.get(body, look, key));
      actor.rig.group.name = `npc:story:${info.id}`;
      actor.tag = new NameTag(info.name);
      this.group.add(actor.rig.group, actor.tag.sprite);
    }
    return actor;
  }

  /** Looks nobody else of this story has yet, as far as there are enough. */
  private lookOf(info: PersonInfo): ReturnType<typeof npcLook> {
    const old = this.looks.get(info.id);
    if (old) return old;
    const used = [...this.looks.values()];
    let best: ReturnType<typeof npcLook> | undefined,
      least = Infinity;
    for (let i = 0; i < 14 && least > 0; i += 1) {
      const look = npcLook({
        id: `story:${info.name}${i || ''}`,
        archetype: info.role ?? 'student',
        body: info.body,
        spawn: [0, 0, 0],
        spawnAt: 0,
        activities: [],
      });
      const same = used.reduce(
        (n, o) =>
          n +
          (o.key === look.key ? 1 : 0) +
          (o.look.person === look.look.person ? 1 : 0),
        0,
      );
      if (same < least) [best, least] = [look, same];
    }
    this.looks.set(info.id, best!);
    return best!;
  }

  get(id: string): Actor | undefined {
    return this.actors.find((a) => a.info.id === id);
  }

  remove(id: string): void {
    const i = this.actors.findIndex((a) => a.info.id === id);
    if (i < 0) return;
    const [gone] = this.actors.splice(i, 1);
    this.free(gone!);
  }

  clear(): void {
    for (const a of this.actors.splice(0)) this.free(a);
  }

  private free(a: Actor) {
    a.tag?.dispose();
    a.bubble?.dispose();
    if (!a.rig) return;
    this.group.remove(a.rig.group);
    a.rig.dispose();
  }

  update(dt: number, feet: Vec3, eyeHeight = 1.6): void {
    const last = this.trail.at(-1);
    const far = last ? Math.hypot(feet[0] - last[0], feet[2] - last[2]) : 9;
    if (far > 6) this.trail.length = 0; // jumped
    if (far > TRAIL_STEP) {
      this.trail.push([...feet]);
      if (this.trail.length > 90) this.trail.shift();
    }
    this.eyes.set(feet[0], feet[1] + eyeHeight, feet[2]);
    for (const a of this.actors) {
      a.step(dt, this.trail, feet);
      if (!a.rig) continue;
      const [x, y, z] = a.position;
      const d = Math.hypot(x - feet[0], z - feet[2]);
      a.rig.group.visible = !a.hidden && d < 90 && !seatMissing(a.under);
      a.rig.group.position.set(x, a.under?.floor ?? y, z);
      a.rig.group.rotation.y = a.yaw;
      a.rig.lookAt = d < this.meets && !a.walking ? this.eyes : undefined;
      a.rig.castShadow = d < 25;
      a.rig.move(a.motion);
      if (a.bubble && a.bubble.text !== a.says?.text) {
        a.bubble.dispose();
        a.bubble = undefined;
      }
      if (a.says && !a.bubble) {
        a.bubble = new Bubble(a.says.text);
        this.group.add(a.bubble.sprite);
      }
      if (a.bubble) {
        a.waits = this.covered(a, feet, d);
        a.bubble.sprite.visible = !a.hidden && d < 20 && !a.waits;
        const size =
          Math.min(1, Math.max(0.35, d / 3.2)) * (a.behind ? 0.64 : 1);
        a.bubble.sprite.material.depthTest = !a.behind && !a.through;
        a.bubble.sprite.scale.set(1.7 * size, 0.85 * size, 1);
        a.bubble.sprite.position.set(x, y + (a.sitting ? 1.62 : 2.1), z);
      }
      const tag = a.tag!;
      tag.sprite.visible =
        !a.hidden &&
        !a.nameless &&
        this.names &&
        d > 0.9 &&
        (d < NAME_FAR || (a.calls && d < 26));
      if (tag.sprite.visible) {
        tag.draw(a.calls);
        // Close by, a name stays as small as it is from three metres.
        const size = Math.min(1, Math.max(0.2, d / 3));
        tag.sprite.scale.set(0.72 * size, 0.18 * size, 1);
        tag.sprite.position.set(
          x,
          y + (a.sitting ? 1.36 : 1.82) + 0.15 * size,
          z,
        );
      }
    }
  }

  /** Would this remark lie over one that is shown already? */
  private covered(a: Actor, feet: Vec3, d: number): boolean {
    const angle = Math.atan2(a.position[0] - feet[0], a.position[2] - feet[2]);
    for (const o of this.actors) {
      if (o === a || !o.bubble?.sprite.visible || !o.says) continue;
      const dx = o.position[0] - feet[0],
        dz = o.position[2] - feet[2];
      const off = Math.atan2(dx, dz) - angle;
      const apart = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
      if (apart < 0.8 / Math.max(1, d) + 0.8 / Math.max(1, Math.hypot(dx, dz)))
        return true;
    }
    return false;
  }

  /** Put somebody on a free spot near a point, looking at it. */
  gather(id: string, at: Vec3, from = 1.3, facing = 0): Actor | undefined {
    const a = this.get(id);
    if (!a) return undefined;
    const spot =
      clearNear(at, {
        from,
        to: from + 3,
        facing,
        avoid: this.actors
          .filter((o) => o !== a && !o.hidden)
          .map((o) => o.position),
      }) ?? at;
    return a.put(
      [spot[0], groundAt(spot[0], spot[2], at[1]), spot[2]],
      Math.atan2(-(at[0] - spot[0]), -(at[2] - spot[2])),
    );
  }

  dispose(): void {
    this.clear();
    this.cache.dispose();
    this.group.removeFromParent();
  }
}
