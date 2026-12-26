import { DoubleSide, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Object3D } from 'three';
import type { Athlete } from '../../minigames/sports/athlete';
import type { Puffs } from '../../minigames/board/puffs';
import type { FilmSet } from '../scene/set';
import { clamp, lerp, smooth } from '../scene/set';
import { Kit } from '../scene/things';
import { crackShape, Tube } from '../scene/tube';
import type { Drops } from '../scene/tube';
import type { Project } from './data';
import { Knob, Push, Screw, Tape } from './rules';

// What all three machines have in common: five broken parts that hands repair,
// a lead with a plug, and a show at the end. Metres; the origin is the middle
// of the table top, +z is where you stand, −z is the hall.

export type Job = Project['jobs'][number];
export interface Part {
  job: Job;
  done: boolean;
  /** Where the hand works. */
  at: Vector3;
  thing: Object3D;
  tag: Group;
  screw?: Screw;
  knob?: Knob;
  push?: Push;
  tape?: Tape;
  /** Both ends of a crack. */
  ends?: readonly [Vector3, Vector3];
  /** The strip of tape on it. */
  strip?: Mesh;
  /** Where the plug lies, and where its lead begins. */
  home?: Vector3;
  root?: Vector3;
  lead?: Tube;
  /** How far a thing goes in when it is pressed. */
  lift?: Vector3;
  needle?: Object3D;
}

/** Everything that a show may use. All places are in the frame of the table top. */
export interface Stage {
  set: FilmSet;
  judges: readonly Athlete[];
  zoya: Athlete;
  hamza: Athlete;
  drops: Drops;
  steam: Puffs;
  random: () => number;
  world(p: Vector3, out?: Vector3): [number, number, number];
  /** Somebody gets wet: brown or clear spots on the shirt. */
  stain(who: number): void;
  play(id: string, at?: Vector3, gain?: number, rate?: number): void;
  say(judge: number, text: string): void;
}

export const SOCKETS = [
  new Vector3(0.71, 0.05, 0.15),
  new Vector3(0.79, 0.05, 0.15),
] as const;
/** The red switch of the strip. */
export const SWITCH = new Vector3(0.61, 0.055, 0.15);

export abstract class Machine {
  readonly group = new Group();
  readonly parts: Part[] = [];
  /** Length of the show (s). */
  abstract readonly seconds: number;
  protected readonly kit: Kit;
  protected readonly red;
  protected time = 0;
  /** The arrow over the red switch: it is the first and the last thing to do. */
  readonly first: Group;
  /** Undone parts when the show begins. */
  broken = 0;

  constructor(
    protected readonly set: FilmSet,
    protected readonly project: Project,
  ) {
    this.kit = new Kit(set);
    this.group.name = `machine:${project.id}`;
    this.red = this.kit.paint('#d3261f', 0.4);
    this.first = this.tag(SWITCH, 0.05);
    this.first.scale.setScalar(1.5);
  }

  protected job(verb: Job['verb']): Job {
    return this.project.jobs.find((j) => j.verb === verb)!;
  }
  /** A red arrow over what is broken. */
  private tag(at: Vector3, high = 0.09): Group {
    const g = new Group();
    const { kit } = this;
    kit.add(g, kit.pipe(0.0005, 0.034, 0.017, 4), this.red, 0, 0.017);
    kit.add(g, kit.box(0.011, 0.028, 0.011), this.red, 0, 0.046);
    g.traverse((o) => (o.castShadow = false));
    kit.fuse(g);
    g.position.copy(at);
    g.userData.y = at.y + high;
    this.group.add(g);
    return g;
  }
  private part(p: Omit<Part, 'done' | 'tag'>, high?: number): Part {
    const part: Part = { ...p, done: false, tag: this.tag(p.at, high) };
    if (p.thing instanceof Group) this.kit.fuse(p.thing);
    this.parts.push(part);
    return part;
  }

  protected plug(home: Vector3, root: Vector3, socket = 0, color = '#22252b') {
    const { kit } = this;
    const g = new Group();
    const body = kit.paint(color, 0.5);
    kit.add(g, kit.box(0.036, 0.03, 0.036, 0.008), body, 0, 0.022);
    kit.add(g, kit.pipe(0.009, 0.02, 0.006), body, 0, 0.046);
    for (const x of [-0.009, 0.009])
      kit.add(
        g,
        kit.pipe(0.0028, 0.018),
        kit.paint('#d5b25a', 0.3, 0.8),
        x,
        -0.002,
      );
    g.position.copy(home);
    g.rotation.z = 1.35;
    this.group.add(g);
    const lead = new Tube(body, () => 0.0042);
    this.set.own(lead.mesh.geometry);
    this.group.add(lead.mesh);
    this.part({
      job: this.job('plug'),
      at: home.clone(),
      thing: g,
      home: home.clone(),
      root,
      lead,
      lift: SOCKETS[socket]!.clone(),
    });
  }
  protected crack(a: Vector3, b: Vector3, dark = '#1b1210') {
    const { kit, group, set } = this;
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const long = a.distanceTo(b);
    const turn = Math.atan2(b.y - a.y, b.x - a.x);
    const lean = Math.atan2(a.z - b.z, b.x - a.x);
    const flat = Math.abs(a.y - b.y) < 0.004;
    const g = new Group();
    g.position.copy(mid);
    if (flat) g.rotation.set(-Math.PI / 2, 0, lean);
    else g.rotation.z = turn;
    const line = new Mesh(
      set.own(crackShape()),
      set.own(
        new MeshStandardMaterial({
          color: dark,
          roughness: 1,
          side: DoubleSide,
        }),
      ),
    );
    line.scale.setScalar(long);
    line.position.z = 0.001;
    g.add(line);
    const strip = kit.add(
      g,
      kit.box(1, 0.034, 0.0012),
      set.own(new MeshStandardMaterial({ color: '#d9a21b', roughness: 0.45 })),
      0,
      0,
      0.0022,
    );
    strip.visible = false;
    group.add(g);
    this.part({
      job: this.job('tape'),
      at: mid,
      thing: g,
      ends: [a, b],
      strip,
      tape: new Tape(),
    });
  }
  protected bolt(at: Vector3, radius = 0.013) {
    const { kit } = this;
    const g = new Group();
    kit.add(
      g,
      kit.pipe(radius, 0.007, radius, 20),
      kit.paint('#c3c7cd', 0.3, 0.8),
      0,
      0,
      0.0035,
      [Math.PI / 2, 0, 0],
    );
    kit.add(g, kit.box(radius * 1.7, 0.0035, 0.002), '#33373d', 0, 0, 0.0074);
    kit.add(
      g,
      kit.pipe(radius * 0.4, 0.02),
      kit.paint('#a9adb3', 0.35, 0.8),
      0,
      0,
      -0.008,
      [Math.PI / 2, 0, 0],
    );
    g.position.copy(at);
    this.group.add(g);
    this.part({ job: this.job('screw'), at, thing: g, screw: new Screw() });
  }
  protected knob(at: Vector3, off: number, radius = 0.034, color = '#c33a2c') {
    const { kit, group } = this;
    const face = kit.sign(radius * 3.2, radius * 3.2, 256, (g, w) => {
      g.clearRect(0, 0, w, w);
      g.translate(w / 2, w / 2);
      g.fillStyle = '#f3efe2';
      g.beginPath();
      g.arc(0, 0, w * 0.49, 0, 7);
      g.fill();
      g.strokeStyle = '#d3261f';
      g.lineWidth = w * 0.07;
      g.beginPath();
      g.arc(0, 0, w * 0.42, 0, 7);
      g.stroke();
      g.strokeStyle = '#1f9d4a';
      g.lineWidth = w * 0.1;
      g.beginPath();
      g.arc(0, 0, w * 0.42, -Math.PI / 2 - 0.26, -Math.PI / 2 + 0.26);
      g.stroke();
    });
    (face.mesh.material as MeshStandardMaterial).transparent = true;
    face.mesh.position.copy(at);
    group.add(face.mesh);
    const g = new Group();
    kit.add(g, kit.pipe(radius, 0.022, radius * 0.88, 20), color, 0, 0, 0.012, [
      Math.PI / 2,
      0,
      0,
    ]);
    kit.add(
      g,
      kit.box(radius * 0.36, radius * 1.9, 0.014, 0.003),
      color,
      0,
      0,
      0.028,
    );
    kit.add(
      g,
      kit.box(radius * 0.16, radius * 0.7, 0.003),
      '#ffffff',
      0,
      radius * 0.55,
      0.0355,
    );
    g.position.copy(at);
    g.rotation.z = off;
    group.add(g);
    this.part(
      { job: this.job('turn'), at, thing: g, knob: new Knob(off) },
      0.075,
    );
  }
  /** `lift`: where the thing stands before it is pushed home. */
  protected presses(at: Vector3, thing: Object3D, lift: Vector3) {
    const { kit, group } = this;
    const gauge = kit.sign(0.024, 0.12, 32, (g, w, h) => {
      g.fillStyle = '#24272d';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#c33a2c';
      g.fillRect(4, 4, w - 8, h - 8);
      g.fillStyle = '#22b255';
      const y = (v: number) => h - 4 - v * (h - 8);
      g.fillRect(4, y(Push.to), w - 8, y(Push.from) - y(Push.to));
    });
    const g = new Group();
    g.add(gauge.mesh);
    const needle = kit.add(
      g,
      kit.box(0.036, 0.006, 0.004),
      '#ffffff',
      0,
      -0.056,
      0.003,
    );
    g.position.set(at.x + 0.105, at.y + 0.03, at.z + 0.02);
    g.visible = false;
    group.add(g, thing);
    needle.userData.gauge = g;
    this.part({
      job: this.job('press'),
      at,
      thing,
      lift,
      push: new Push(),
      needle,
    });
  }

  private hover(tag: Group) {
    tag.position.y =
      tag.userData.y + 0.012 * Math.sin(this.time * 5 + tag.position.x * 9);
    tag.rotation.y = this.time * 2;
  }
  /** Puts everything where the work of the hands has brought it. */
  update(dt: number, now?: Part, turn?: 'switch' | 'parts') {
    this.time += dt;
    this.first.visible = turn === 'switch';
    this.hover(this.first);
    for (const p of this.parts) {
      const { tag, thing } = p;
      tag.visible =
        turn === 'parts' &&
        !p.done &&
        p !== now &&
        this.broken === 0 &&
        !this.shown;
      this.hover(tag);
      if (p.screw) {
        thing.position.z = p.at.z + 0.013 * (1 - p.screw.share);
        thing.rotation.z =
          -p.screw.turned + (p.done ? 0 : Math.sin(this.time * 3) * 0.05);
      }
      if (p.knob) thing.rotation.z = p.knob.off;
      if (p.tape && p.strip && p.ends) {
        const long = p.ends[0].distanceTo(p.ends[1]) * 1.16;
        const k = p.tape.share;
        p.strip.visible = k > 0.02;
        p.strip.scale.x = Math.max(0.001, long * k);
        p.strip.position.x = -long / 2 + (long * k) / 2;
      }
      if (p.push && p.lift && p.needle) {
        const k = p.done ? 1 : p.push.value * 0.8;
        thing.position.lerpVectors(p.lift, p.at, k);
        thing.rotation.z = (1 - smooth(k)) * 0.35;
        (p.needle.userData.gauge as Group).visible = !p.done && p === now;
        p.needle.position.y = -0.056 + 0.112 * p.push.value;
      }
      if (p.lead && p.root) {
        const { lead } = p;
        const end = thing.position;
        lead.a.copy(p.root);
        lead.d.set(end.x, end.y + (p.done ? 0.052 : 0.03), end.z);
        lead.b.copy(lead.a).lerp(lead.d, 0.3).setY(0.012);
        lead.c.copy(lead.d).lerp(lead.a, 0.22);
        lead.c.y = p.done ? 0.13 : end.y + 0.03;
        lead.update();
      }
    }
    this.live(dt);
  }
  protected shown = false;

  /** Small life before the show: a leak drips, a flower hangs its head. */
  protected abstract live(dt: number): void;

  begin(stage: Stage) {
    this.broken = this.parts.filter((p) => !p.done).length;
    this.shown = true;
    this.open(stage);
  }
  protected abstract open(stage: Stage): void;
  /** One frame of the show at second `t`. */
  abstract show(dt: number, t: number, stage: Stage): void;
  /** Camera of the show; returns the lens. */
  abstract film(t: number, eye: Vector3, look: Vector3): number;
  abstract stop(): void;
}

/** 0 before a, 1 after b. */
export const ramp = (t: number, a: number, b: number) =>
  smooth(clamp((t - a) / (b - a), 0, 1));
/** 0 → 1 → 0 between a and d. */
export const wave = (t: number, a: number, b: number, c: number, d: number) =>
  ramp(t, a, b) * (1 - ramp(t, c, d));
/** True in the one frame that passes `at`. */
export const now = (t: number, dt: number, at: number) =>
  t >= at && t - dt < at;
export { clamp, lerp, smooth };
