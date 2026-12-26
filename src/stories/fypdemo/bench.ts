import {
  Group,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import type { Mesh } from 'three';
import type { Vec3 } from '../../minigames/types';
import type { FilmSet } from '../scene/set';
import { Kit } from '../scene/things';
import type { Patch } from '../kit/hall';
import { SOCKETS, SWITCH } from './machine';

// Three tables in the hall with cloth and poster, the strip with the red
// switch, and what the neighbours have brought.

export const TABLE = 0.78;
const COLORS = ['#1b6f8a', '#8a3b2c', '#3f7a45'];

export class Bench {
  readonly group = new Group();
  readonly kit: Kit;
  private readonly rocker = new Group();
  private readonly lamp: MeshStandardMaterial;
  private readonly spin = new Group();
  readonly roll = new Group();
  /** The tip is at its zero, the handle towards +z. */
  readonly driver = new Group();
  private readonly shelf: Mesh[] = [];
  private t = 0;

  constructor(
    set: FilmSet,
    /** Left, middle and right as you stand behind the middle one. */
    patches: readonly Patch[],
    mine: { title: string; line: string; points: readonly string[] },
    rivals: readonly string[],
  ) {
    this.kit = new Kit(set);
    set.group.add(this.group);
    this.lamp = set.own(
      new MeshStandardMaterial({
        color: '#b3180f',
        emissive: '#ff2a12',
        emissiveIntensity: 1.3,
        roughness: 0.4,
      }),
    );
    patches.forEach((p, i) => {
      const [title, line] = rivals[i === 0 ? 0 : 1]!.split(': ');
      const g = this.table(
        p.at,
        p.yaw,
        COLORS[i]!,
        i === 1
          ? mine
          : {
              title: title!,
              line: `It ${line!}`.replace('It which', 'Which'),
              points: [],
            },
      );
      if (i === 1) this.strip(g);
      else if (i === 0) this.books(g);
      else this.cooler(g);
      this.kit.fuse(g);
    });
  }

  private table(
    at: Vec3,
    yaw: number,
    color: string,
    poster: { title: string; line: string; points: readonly string[] },
  ) {
    const { kit } = this;
    const g = new Group();
    g.position.set(...at);
    g.rotation.y = yaw;
    this.group.add(g);
    kit.add(
      g,
      kit.box(1.8, 0.035, 0.76, 0.008),
      kit.paint('#d9c7a5', 0.6),
      0,
      TABLE - 0.0178,
      0,
    );
    const cloth = kit.paint(color, 0.95);
    kit.add(
      g,
      kit.box(1.82, TABLE - 0.09, 0.015),
      cloth,
      0,
      TABLE / 2 + 0.02,
      -0.385,
    );
    for (const x of [-0.905, 0.905])
      kit.add(
        g,
        kit.box(0.015, TABLE - 0.09, 0.77),
        cloth,
        x,
        TABLE / 2 + 0.02,
        0,
      );
    // The poster behind, for whoever stands in front.
    const board = kit.sign(1.1, 1.5, 512, (c, w, h) => {
      c.fillStyle = '#fbf8ef';
      c.fillRect(0, 0, w, h);
      c.fillStyle = color;
      c.fillRect(0, 0, w, h * 0.2);
      c.fillStyle = '#ffffff';
      c.textAlign = 'center';
      c.font = '800 62px "Segoe UI", sans-serif';
      c.fillText(poster.title, w / 2, h * 0.125, w * 0.9);
      c.fillStyle = '#23262d';
      c.font = '600 30px "Segoe UI", sans-serif';
      lines(c, poster.line, w * 0.84).forEach((l, i) =>
        c.fillText(l, w / 2, h * 0.28 + i * 38),
      );
      c.textAlign = 'left';
      c.font = '28px "Segoe UI", sans-serif';
      poster.points.forEach((p, i) => {
        c.fillStyle = color;
        c.beginPath();
        c.arc(w * 0.11, h * 0.475 + i * 62, 9, 0, 7);
        c.fill();
        c.fillStyle = '#23262d';
        c.fillText(p, w * 0.16, h * 0.485 + i * 62, w * 0.76);
      });
      // A graph that goes up, as on every poster.
      c.strokeStyle = '#8b8f97';
      c.lineWidth = 3;
      c.strokeRect(w * 0.1, h * 0.7, w * 0.8, h * 0.23);
      c.strokeStyle = color;
      c.lineWidth = 7;
      c.beginPath();
      for (let i = 0; i <= 8; i += 1)
        c.lineTo(
          w * (0.13 + i * 0.09),
          h * (0.9 - 0.0026 * i * i - (i % 2 ? 0.012 : 0)),
        );
      c.stroke();
    });
    board.mesh.position.set(0, 1.62, 1.68);
    board.mesh.rotation.y = Math.PI;
    g.add(board.mesh);
    kit.add(g, kit.box(1.16, 1.56, 0.03), '#5a4634', 0, 1.62, 1.7);
    for (const x of [-0.5, 0.5])
      kit.add(g, kit.box(0.045, 0.9, 0.045), '#5a4634', x, 0.45, 1.71);
    return g;
  }

  /** Four sockets and a red switch: this one comes first. */
  private strip(to: Group) {
    const { kit } = this;
    const g = new Group();
    g.position.y = TABLE;
    kit.add(
      g,
      kit.box(0.32, 0.036, 0.075, 0.01),
      kit.paint('#efece4', 0.45),
      0.71,
      0.032,
      SWITCH.z,
    );
    for (const s of SOCKETS) {
      kit.add(
        g,
        kit.pipe(0.024, 0.004),
        kit.paint('#d2cfc6', 0.5),
        s.x,
        0.0505,
        s.z,
      );
      for (const x of [-0.009, 0.009])
        kit.add(g, kit.pipe(0.0036, 0.002), '#1b1b1e', s.x + x, 0.0528, s.z);
    }
    this.rocker.position.copy(SWITCH);
    kit.add(this.rocker, kit.box(0.046, 0.017, 0.032, 0.004), this.lamp);
    kit.add(
      this.rocker,
      kit.box(0.002, 0.002, 0.014),
      '#ffffff',
      0.013,
      0.0088,
    );
    g.add(this.rocker);
    // Its lead goes over the edge to the wall.
    kit.add(g, kit.pipe(0.006, 0.1), '#efece4', 0.9, 0.03, SWITCH.z, [
      0,
      0,
      Math.PI / 2,
    ]);
    // Tools, tape, a cold glass: a table before a demo.
    // Both go into the hand when they are needed.
    kit.add(
      this.roll,
      new TorusGeometry(0.036, 0.013, 10, 26),
      kit.paint('#d9a21b', 0.45),
    );
    const lie: [number, number, number] = [Math.PI / 2, 0, 0];
    kit.add(
      this.driver,
      kit.pipe(0.011, 0.1),
      kit.paint('#e0532b', 0.4),
      0,
      0,
      0.16,
      lie,
    );
    kit.add(
      this.driver,
      kit.pipe(0.003, 0.11),
      kit.paint('#b9bec4', 0.3, 0.8),
      0,
      0,
      0.055,
      lie,
    );
    g.add(this.roll, kit.fuse(this.driver));
    this.tools(1, undefined, undefined, 0);
    kit.add(
      g,
      kit.box(0.19, 0.006, 0.14),
      '#f3efe2',
      -0.74,
      0.003,
      0.02,
      [0, 0.3, 0],
    );
    to.add(kit.fuse(g));
  }
  turn(on: boolean) {
    this.rocker.rotation.z = on ? -0.2 : 0.2;
    this.lamp.emissiveIntensity = on ? 1.3 : 0;
  }
  /** Where the switch is, for the hand and the mouse (table top frame). */
  static readonly switchAt = SWITCH;

  /** Kitab Khoj: a little cart that looks for books. */
  private books(to: Group) {
    const { kit } = this;
    const g = new Group();
    g.position.y = TABLE;
    const paints = [
      '#a8452f',
      '#2f5d8c',
      '#c8973e',
      '#3f7a45',
      '#6a4a7d',
      '#c9c2b0',
    ];
    for (let i = 0; i < 13; i += 1) {
      const b = kit.add(
        g,
        kit.box(0.032, 0.2 + (i % 3) * 0.02, 0.14),
        paints[i % 6]!,
        -0.5 + i * 0.037,
        0.1 + (i % 3) * 0.01,
        -0.1,
      );
      this.shelf.push(b);
    }
    kit.add(g, kit.box(0.54, 0.01, 0.17), '#5a4634', -0.28, 0.005, -0.1);
    kit.add(
      this.spin,
      kit.box(0.16, 0.05, 0.1, 0.015),
      kit.paint('#e9e4d8', 0.4),
      0,
      0.045,
    );
    kit.add(this.spin, kit.pipe(0.02, 0.05), '#22252b', 0, 0.09);
    kit.add(
      this.spin,
      new SphereGeometry(0.018, 12, 8),
      kit.paint('#58d0ff', 0.1),
      0,
      0.12,
      -0.012,
    );
    for (const x of [-0.055, 0.055])
      for (const z of [-0.05, 0.05])
        kit.add(this.spin, kit.pipe(0.022, 0.012), '#17181b', x, 0.022, z, [
          Math.PI / 2,
          0,
          0,
        ]);
    this.spin.position.set(0, 0, 0.08);
    g.add(kit.fuse(this.spin));
    this.laptop(g, 0.5);
    to.add(kit.fuse(g));
  }
  private readonly fan = new Group();
  /** Cooler Watch: a water cooler with a thermometer for a face. */
  private cooler(to: Group) {
    const { kit } = this;
    const g = new Group();
    g.position.y = TABLE;
    kit.add(
      g,
      kit.box(0.26, 0.34, 0.24, 0.02),
      kit.paint('#dfe6ea', 0.35),
      0.2,
      0.17,
      -0.05,
    );
    kit.add(
      g,
      kit.pipe(0.1, 0.17, 0.08, 20),
      kit.paint('#7fc4e2', 0.15),
      0.2,
      0.43,
      -0.05,
    );
    kit.add(g, kit.box(0.05, 0.03, 0.05), '#2f5d8c', 0.2, 0.17, -0.19);
    kit.add(this.fan, kit.box(0.11, 0.016, 0.006), '#c33a2c', 0, 0);
    kit.add(this.fan, kit.box(0.016, 0.11, 0.006), '#c33a2c', 0, 0);
    this.fan.position.set(0.2, 0.27, -0.176);
    g.add(kit.fuse(this.fan));
    this.laptop(g, -0.42);
    to.add(kit.fuse(g));
  }
  private laptop(g: Group, x: number) {
    const { kit } = this;
    kit.add(g, kit.box(0.34, 0.016, 0.24, 0.005), '#24272d', x, 0.008, 0.12);
    kit.add(
      g,
      kit.box(0.34, 0.225, 0.012, 0.005),
      '#24272d',
      x,
      0.12,
      -0.02,
      [0.22, 0, 0],
    );
  }

  /** Tape and screwdriver go to where they work (table top frame), or home. */
  tools(k: number, tape?: Vector3, screw?: Vector3, turn = 0) {
    const { roll, driver } = this;
    if (tape) roll.position.lerp(tape, k);
    else roll.position.lerp(this.spot.set(-0.72, 0.013, 0.24), k);
    roll.rotation.x += ((tape ? 0 : Math.PI / 2) - roll.rotation.x) * k;
    if (screw) driver.position.lerp(screw, k);
    else driver.position.lerp(this.spot.set(-0.543, 0.012, 0.142), k);
    driver.rotation.y += ((screw ? 0 : -0.507) - driver.rotation.y) * k;
    driver.rotation.z = turn;
  }
  private readonly spot = new Vector3();

  update(dt: number) {
    this.t += dt;
    const x = Math.sin(this.t * 0.7);
    this.spin.position.x = -0.05 + 0.2 * x;
    this.spin.rotation.y = Math.cos(this.t * 0.7) > 0 ? 0 : Math.PI;
    this.fan.rotation.z -= dt * 7;
  }
}

function lines(g: CanvasRenderingContext2D, text: string, wide: number) {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (g.measureText(next).width > wide && line) {
      out.push(line);
      line = word;
    } else line = next;
  }
  out.push(line);
  return out;
}

export const onTable = (v: Vector3) => v.setY(v.y + TABLE);
