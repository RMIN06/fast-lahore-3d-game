import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CapsuleGeometry,
  CircleGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import type { Ray } from 'three';
import { fxLoop, fxPlay, fxWant } from '../../fx/sound';
import { Pointing } from '../../minigames/free/pointing';
import type { WorldHud } from '../../minigames/types';
import { parseTime } from '../../systems/time';
import { FAIR } from '../../systems/weather';
import { drawnGroundAt } from '../../world/footing';
import type { Actor } from '../kit/cast';
import { openPlace } from '../kit/ground';
import { spotOf } from '../kit/places';
import { Props, SIGN } from '../kit/props';
import { Forge, own, visit } from '../kit/scene';
import type { Script, Stage, Step } from '../kit/stage';
import { Acting, aside, Frame, missionDone, Words } from './club';
import type { Club } from './club';
import type { SocietyData } from './data';
import { quiz } from './sheet';
import {
  against,
  blow,
  breathe,
  DRAIN,
  FINISH,
  float,
  LAST,
  LEAVES,
  meet,
  newBoat,
  pointAt,
  START,
  steer,
  STEP,
  STONES,
  stream,
} from './stream';
import type { Boat } from './stream';

// Paper boats after the rain: four of them in a chain of puddles on the car
// park. The mouse is a mouth. Blow from behind, breathe in, keep away from
// stones, the frog and the drain.

/** Water stands so high above the asphalt (m). */
const LEVEL = 0.022;
const FORCE = 2.4,
  RIVAL = 2.2;
/** How long the winner waits for the others (s). */
const PATIENCE = 14;
/** After this the race is over, also when a boat hangs somewhere (s). */
const LONGEST = 240;
const RINGS = 46,
  PUFFS = 26;

/** The branch with the new rain has rings on its puddles; ours do without it. */
interface Water {
  ring?(at: readonly number[], radius: number): void;
}
const water = import.meta.glob<Water>('../../fx/water.ts');

export class Puddles implements Club {
  help = 'The mouse is where you blow from; hold the button to blow';
  readonly mouse: Pointing;
  readonly boats: Boat[];
  private readonly root = new Group();
  readonly frame: Frame;
  private readonly words: Words;
  private readonly acting: Acting;
  private readonly people: Actor[] = [];
  private readonly nimra: Actor;
  private view: 'card' | 'race' | 'end' = 'card';
  private dt = 0;
  private time = 0;
  private endFor = 0;
  blowing = false;
  private readonly mouth = { x: 0, z: 0 };
  private readonly wind = { x: 0, z: 0 };
  private placed = 0;
  private frog = { side: 0, t: 0, wait: 2.5 };
  private ahead = { x: 0, z: 0 };
  private went = 0;
  private readonly said = new Set<string>();
  private readonly ringList = Array.from({ length: RINGS }, () => ({
    x: 0,
    z: 0,
    t: 9,
    r: 0.2,
  }));
  private ringAt = 0;
  private readonly puffs = Array.from({ length: PUFFS }, (_, i) => ({
    x: 0,
    y: 0,
    z: 0,
    dx: 0,
    dz: 0,
    t: 1 + i,
  }));
  private puffAt = 0;
  private drip = 0;
  private art: ReturnType<Puddles['draw']> | undefined;
  private rain: Water | undefined;
  private readonly breath = fxLoop('fx-societyweek-blow', { gain: 0 });
  private readonly lap = fxLoop('fx-societyweek-water', { gain: 0 });
  private readonly gurgle = fxLoop('fx-societyweek-gurgle', { gain: 0 });
  private readonly eye = new Vector3();
  private readonly look = new Vector3();

  constructor(
    private readonly s: Stage,
    private readonly data: SocietyData,
  ) {
    fxWant('societyweek', 'radio');
    const { puddles: d } = data;
    const from = spotOf(d.place).position;
    const at = openPlace(from, 8, 30) ?? from;
    // People stand on the ground, the water lies on the paving as it is drawn.
    const feet = new Frame(at, 0);
    this.frame = new Frame([at[0], drawnGroundAt(at[0], at[2]), at[2]], 0);
    this.words = new Words(s);
    this.acting = new Acting(s);
    s.at(d.day, parseTime(d.time), { ...FAIR, cloud: 0.62, wind: [1.2, 0.6] });
    s.cast.names = false;
    s.cast.meets = 0;
    this.root.position.set(...this.frame.at);
    s.add(this.root);
    visit(s, this.frame.at, 16);
    this.boats = [-0.5, 0.17, -0.17, 0.5].map((side) => newBoat(side));

    // Those who folded the other boats, and Nimra at the string.
    const fans = data.planes.crowd;
    const places = [
      [-3.6, 6.3],
      [-3.4, 2.1],
      [2.2, 0.4],
      [-7.2, -3.6],
      [3.6, -6.3],
      [7.6, 2.4],
    ] as const;
    fans.slice(0, places.length).forEach((p, i) => {
      const a = s.cast.add(p);
      const [x, z] = places[i]!;
      a.put(feet.free(x, z), 0);
      a.nameless = true;
      a.face = this.frame.world(0, 0, 0);
      this.people.push(a);
    });
    this.nimra = s.cast.add(data.helper);
    const end = pointAt(FINISH + 0.4, 2);
    this.nimra.put(feet.free(...end), 0);
    this.nimra.face = this.frame.world(...triple(pointAt(FINISH - 1)));
    if (s.drawn) this.art = this.draw();
    for (const load of Object.values(water))
      void load().then(
        (m) => (this.rain = m),
        () => undefined,
      );
    this.mouse = new Pointing(s.ctx, {
      move: (ray) => this.point(ray),
      press: (ray) => {
        this.point(ray);
        this.blowing = true;
      },
      release: () => (this.blowing = false),
    });
    const [mx, mz] = pointAt(START - 0.5);
    this.mouth.x = mx;
    this.mouth.z = mz;
    s.each((dt) => this.tick(dt));
    s.camera = () => this.film();
    s.onEnd(() => {
      for (const l of [this.breath, this.lap, this.gurgle]) l.stop();
      this.mouse.dispose();
    });
  }

  hold() {
    this.blowing = false;
    for (const l of [this.breath, this.lap, this.gurgle]) l.set({ gain: 0 });
  }

  /** Where the mouth is: the point of the water under the mouse. */
  point(ray: Ray): void {
    const [ax, ay, az] = this.frame.at;
    const t = (ay + LEVEL - ray.origin.y) / (ray.direction.y || -1e-6);
    if (t < 0) return;
    this.mouth.x = ray.origin.x + ray.direction.x * t - ax;
    this.mouth.z = ray.origin.z + ray.direction.z * t - az;
  }

  // ------------------------------------------------------------------ things

  private draw() {
    const { s, root, data } = this;
    const W = 16,
      H = 13;
    /** Water as white on black, `more` metres wider, with a soft edge. */
    const mask = (more: number, soft: number) => {
      const c = document.createElement('canvas');
      c.width = 1024;
      c.height = Math.round((1024 * H) / W);
      const g = c.getContext('2d');
      const k = 1024 / W;
      if (g) {
        g.fillStyle = '#000';
        g.fillRect(0, 0, c.width, c.height);
        g.filter = `blur(${soft}px)`;
        g.fillStyle = '#fff';
        stream.forEach((b, i) => {
          if (i % 2) return;
          const uneven = 0.07 * Math.sin(i * 0.31) + 0.05 * Math.sin(i * 0.83);
          g.beginPath();
          g.arc(
            (b.x + W / 2) * k,
            (b.z + H / 2) * k,
            Math.max(0.1, b.w + more + uneven) * k,
            0,
            7,
          );
          g.fill();
        });
      }
      const map = new CanvasTexture(c);
      map.flipY = true;
      s.onEnd(() => map.dispose());
      return map;
    };
    const plate = (y: number, material: MeshStandardMaterial) => {
      const m = own(
        s,
        new Mesh(new PlaneGeometry(W, H).rotateX(-Math.PI / 2), material),
      );
      m.position.y = y;
      m.receiveShadow = true;
      root.add(m);
      return m;
    };
    plate(
      0.008,
      new MeshStandardMaterial({
        color: '#17181a',
        roughness: 0.55,
        transparent: true,
        opacity: 0.62,
        alphaMap: mask(0.2, 14),
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetUnits: -1,
      }),
    ).renderOrder = 1;
    const waves = ripples();
    s.onEnd(() => waves.dispose());
    waves.repeat.set(9, 7.3);
    plate(
      LEVEL,
      new MeshStandardMaterial({
        color: '#5d7480',
        roughness: 0.07,
        metalness: 0.35,
        transparent: true,
        opacity: 0.86,
        alphaMap: mask(0, 3),
        bumpMap: waves,
        bumpScale: 0.6,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetUnits: -1,
      }),
    ).renderOrder = 2;

    // Stones, leaves, the drain.
    const f = new Forge();
    STONES.forEach((p, i) => {
      f.add(
        'matte',
        new DodecahedronGeometry(1, 0),
        i % 2 ? '#8b8478' : '#77736c',
        [p.x, 0.03, p.z],
        [i, i * 2.1, 0],
        [p.r * 1.05, p.r * 0.75, p.r],
      );
      if (i % 3 === 0)
        f.add(
          'matte',
          new DodecahedronGeometry(1, 0),
          '#9a9284',
          [p.x + p.r * 1.1, 0.012, p.z + p.r * 0.6],
          [i, i, i],
          p.r * 0.33,
        );
    });
    for (const p of LEAVES)
      f.add(
        'satin',
        new CircleGeometry(p.r * 1.25, 26, 0.35, Math.PI * 2 - 0.7),
        '#4f8f3f',
        [p.x, LEVEL + 0.012, p.z],
        [-Math.PI / 2, p.x * 3, 0],
      );
    f.add(
      'metal',
      new CylinderGeometry(DRAIN.r * 1.25, DRAIN.r * 1.25, 0.012, 28),
      '#2a2c2f',
      [DRAIN.x, LEVEL + 0.002, DRAIN.z],
    );
    for (let i = -2; i <= 2; i += 1)
      f.add(
        'matte',
        new BoxGeometry(0.022, 0.014, DRAIN.r * 2.1 * Math.cos(i * 0.42)),
        '#060708',
        [DRAIN.x + i * 0.055, LEVEL + 0.004, DRAIN.z],
      );
    // Finish: two pencils, a string, small flags.
    const [ax, az] = pointAt(FINISH, -1.12),
      [bx, bz] = pointAt(FINISH, 1.12);
    for (const [x, z] of [
      [ax, az],
      [bx, bz],
    ] as const) {
      f.add('satin', new CylinderGeometry(0.03, 0.03, 0.62, 6), '#f0b429', [
        x,
        0.31,
        z,
      ]);
      f.add('satin', new CylinderGeometry(0.031, 0.031, 0.05, 6), '#d86a7a', [
        x,
        0.645,
        z,
      ]);
      f.add(
        'matte',
        new SphereGeometry(0.075, 12, 8),
        '#6f5d4d',
        [x, 0.01, z],
        [0, 0, 0],
        [1, 0.6, 1],
      );
    }
    const flags = ['#d8574a', '#e9a93a', '#4f86d9', '#3fa36b', '#f3efe4'];
    const long = Math.hypot(bx - ax, bz - az),
      turn = Math.atan2(-(bz - az), bx - ax);
    f.add(
      'matte',
      new BoxGeometry(long, 0.006, 0.006),
      '#f3efe4',
      [(ax + bx) / 2, 0.6, (az + bz) / 2],
      [0, turn, 0],
    );
    for (let i = 0; i < 11; i += 1) {
      const k = (i + 0.5) / 11;
      f.add(
        'matte',
        triangle(0.075, 0.1),
        flags[i % 5]!,
        [ax + (bx - ax) * k, 0.6, az + (bz - az) * k],
        [0, turn, 0],
      );
    }
    // The chalk line at the start.
    const [sx, sz] = pointAt(START + 0.24);
    const b0 = stream[Math.round(START / STEP)]!;
    for (const side of [-1, 1])
      f.add(
        'matte',
        new BoxGeometry(0.75, 0.006, 0.05),
        '#f7f5ec',
        [sx - b0.dz * side * 1.4, 0.012, sz + b0.dx * side * 1.4],
        [0, Math.atan2(-b0.dx, -b0.dz), 0],
      );
    f.into(s, root);

    const map = quiz(s);
    const colors = ['#ffffff', ...data.puddles.boats.map((b) => b.color)];
    const shells = colors.map((color, i) => {
      const m = own(
        s,
        new Mesh(
          boat(),
          new MeshStandardMaterial({
            color,
            ...(i ? {} : { map }),
            roughness: 0.92,
            side: DoubleSide,
            flatShading: true,
          }),
        ),
      );
      m.castShadow = true;
      m.scale.setScalar(1.15);
      root.add(m);
      return m;
    });
    // The own one has a flag, so that it is found again.
    const pin = new Forge();
    pin.add(
      'matte',
      new CylinderGeometry(0.0025, 0.0025, 0.13, 5),
      '#c98b52',
      [0, 0.2, 0],
    );
    pin.add('matte', triangle(0.07, 0.085, true), '#ff5a2e', [0.0, 0.262, 0]);
    pin.into(s, shells[0]!);

    const frog = this.frogShape();
    const rings = own(
      s,
      new InstancedMesh(
        new RingGeometry(0.93, 1, 40).rotateX(-Math.PI / 2),
        new MeshBasicMaterial({
          color: '#e8f4f8',
          transparent: true,
          opacity: 0.34,
          depthWrite: false,
        }),
        RINGS,
      ),
    );
    rings.frustumCulled = false;
    rings.renderOrder = 3;
    root.add(rings);
    const puffs = own(
      s,
      new InstancedMesh(
        new SphereGeometry(1, 8, 6),
        new MeshBasicMaterial({
          color: '#ffffff',
          transparent: true,
          opacity: 0.26,
          depthWrite: false,
        }),
        PUFFS,
      ),
    );
    puffs.frustumCulled = false;
    puffs.renderOrder = 4;
    root.add(puffs);
    // The mouth: two lips where the mouse is, turned to the player.
    const lips = new Group();
    const mouth = new Forge();
    const lip = new SphereGeometry(1, 18, 12);
    for (const x of [-1, 1])
      mouth.add(
        'glow',
        lip.clone(),
        '#e8615a',
        [x * 0.021, 0.021, 0],
        [0, 0, x * -0.42],
        [0.034, 0.015, 0.013],
      );
    mouth.add(
      'glow',
      lip.clone(),
      '#d94f4b',
      [0, -0.021, 0],
      [0, 0, 0],
      [0.042, 0.017, 0.013],
    );
    mouth.add(
      'glow',
      lip,
      '#4a1418',
      [0, 0.001, -0.006],
      [0, 0, 0],
      [0.034, 0.02, 0.006],
    );
    mouth.into(s, lips);
    root.add(lips);
    const props = new Props(s);
    root.add(props.group);
    const sign = props.picture(0.62, 0.24, 256, (g, w, h) => {
      g.fillStyle = '#fbf8ef';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#22314f';
      g.font = `700 ${h * 0.62}px ${SIGN}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('FINISH', w / 2, h * 0.55);
    });
    sign.mesh.position.set((ax + bx) / 2, 0.76, (az + bz) / 2);
    const bf = stream[Math.round(FINISH / STEP)]!;
    sign.mesh.rotation.y = Math.atan2(-bf.dx, -bf.dz);
    const plain = props.box([0.64, 0.26, 0.012], [0, 0, 0], '#efe9da');
    plain.position.copy(sign.mesh.position);
    plain.position.x += bf.dx * 0.01;
    plain.position.z += bf.dz * 0.01;
    plain.rotation.y = sign.mesh.rotation.y;
    return { shells, frog, rings, puffs, lips, waves };
  }

  private frogShape() {
    const { s, root } = this;
    const f = new Forge();
    const g = '#5aa53c',
      belly = '#dbe8a4';
    f.add(
      'satin',
      new SphereGeometry(0.085, 20, 14),
      g,
      [0, 0.065, 0.01],
      [-0.35, 0, 0],
      [0.95, 0.72, 1.15],
    );
    f.add(
      'satin',
      new SphereGeometry(0.07, 18, 12),
      belly,
      [0, 0.05, -0.025],
      [0, 0, 0],
      [0.92, 0.6, 1],
    );
    f.add(
      'satin',
      new SphereGeometry(0.066, 20, 14),
      g,
      [0, 0.105, -0.07],
      [0, 0, 0],
      [1.12, 0.66, 0.95],
    );
    f.add(
      'matte',
      new TorusGeometry(0.05, 0.004, 6, 18, Math.PI * 0.8),
      '#2c5220',
      [0, 0.106, -0.083],
      [Math.PI / 2, 0, Math.PI * 1.1],
    );
    for (const x of [-1, 1]) {
      f.add('satin', new SphereGeometry(0.024, 14, 10), g, [
        x * 0.036,
        0.143,
        -0.075,
      ]);
      f.add('satin', new SphereGeometry(0.019, 14, 10), '#fff7d8', [
        x * 0.038,
        0.149,
        -0.086,
      ]);
      f.add('matte', new SphereGeometry(0.0095, 10, 8), '#14161a', [
        x * 0.04,
        0.151,
        -0.101,
      ]);
      f.add(
        'satin',
        new CapsuleGeometry(0.024, 0.075, 4, 10),
        g,
        [x * 0.083, 0.04, 0.045],
        [1.2, x * 0.5, 0],
      );
      f.add(
        'satin',
        new CapsuleGeometry(0.011, 0.05, 4, 8),
        g,
        [x * 0.05, 0.03, -0.085],
        [0.2, 0, x * 0.3],
      );
      f.add(
        'satin',
        new SphereGeometry(0.022, 10, 6),
        g,
        [x * 0.095, 0.01, -0.005],
        [0, 0, 0],
        [1, 0.3, 1.5],
      );
    }
    const body = new Group();
    f.into(s, body);
    root.add(body);
    return body;
  }

  // ------------------------------------------------------------------- water

  private ring(x: number, z: number, r: number) {
    const q = this.ringList[this.ringAt]!;
    this.ringAt = (this.ringAt + 1) % RINGS;
    q.x = x;
    q.z = z;
    q.r = r;
    q.t = 0;
    if (r > 0.3) this.rain?.ring?.(this.frame.world(x, LEVEL, z), r);
  }

  private readonly m4 = new Matrix4();
  private readonly p = new Vector3();
  private readonly q = new Quaternion();
  private readonly k = new Vector3();

  private tick(dt: number) {
    this.dt = dt;
    const { s, art, boats, m4, p, q, k } = this;
    // Drops from the trees, still.
    this.drip -= dt;
    if (this.drip <= 0) {
      this.drip = 0.16 + s.random() * 0.3;
      const m = s.random() * LAST * STEP;
      const [x, z] = pointAt(m, (s.random() - 0.5) * 1.1);
      this.ring(x, z, 0.12 + s.random() * 0.1);
      if (Math.hypot(x - this.ahead.x, z - this.ahead.z) < 2)
        fxPlay('fx-societyweek-plop', {
          gain: 0.18,
          rate: 1.5,
          at: this.frame.world(x, 0, z),
        });
    }
    if (!art) return;
    const t = s.clock;
    art.waves.offset.set(t * 0.012, t * 0.021);
    q.identity();
    this.ringList.forEach((o, i) => {
      o.t += dt;
      const u = o.t / (0.7 + o.r);
      k.setScalar(u < 1 ? o.r * (0.15 + 0.85 * Math.sqrt(u)) : 0);
      art.rings.setMatrixAt(
        i,
        m4.compose(p.set(o.x, LEVEL + 0.006 + i * 0.0001, o.z), q, k),
      );
    });
    art.rings.instanceMatrix.needsUpdate = true;
    this.puffs.forEach((o, i) => {
      o.t += dt * 2.4;
      o.x += o.dx * dt;
      o.z += o.dz * dt;
      const u = o.t;
      k.setScalar(
        u < 1
          ? (0.012 + 0.05 * u) * Math.sin(Math.PI * Math.min(1, u * 1.1 + 0.05))
          : 0,
      );
      art.puffs.setMatrixAt(i, m4.compose(p.set(o.x, o.y, o.z), q, k));
    });
    art.puffs.instanceMatrix.needsUpdate = true;
    boats.forEach((b, i) => {
      const m = art.shells[i]!;
      const down = b.sunk > 0 ? Math.min(1, (2.2 - b.sunk) / 1.1) : 0;
      m.visible = down < 1;
      m.position.set(
        b.x,
        LEVEL - 0.012 - down * 0.2 + 0.004 * Math.sin(t * 2.6 + i * 2),
        b.z,
      );
      m.rotation.set(
        0.05 * Math.sin(t * 2.1 + i) + down * 0.9,
        b.yaw + down * 7,
        0.06 * Math.sin(t * 2.7 + i * 1.7) - b.spin * 0.12,
        'YXZ',
      );
    });
    const me = boats[0]!;
    // Pursed while it blows, wide open when the breath is gone.
    const { lips } = art;
    lips.position.set(this.mouth.x, 0.085, this.mouth.z);
    lips.quaternion.copy(this.mouse.camera.quaternion);
    lips.visible = this.view === 'race';
    const shake = me.blows ? 0.06 * Math.sin(t * 40) : 0;
    if (me.blows) lips.scale.set(0.95 + shake, 1.35 - shake, 1.4);
    else if (me.empty) lips.scale.set(1.5, 2.3, 1.4);
    else lips.scale.set(1.5, 1.4, 1.4);
    this.sits(art.frog);
  }

  /** The frog on its leaf, or in the air between the two. */
  private sits(frog: Group) {
    const { side, t } = this.frog;
    const a = LEAVES[side as 0 | 1],
      b = LEAVES[(1 - side) as 0 | 1];
    const k = Math.min(1, t);
    const swell = 1 + 0.05 * Math.sin(this.s.clock * 5);
    frog.position.set(
      a.x + (b.x - a.x) * k,
      LEVEL + 0.012 + Math.sin(k * Math.PI) * 0.34,
      a.z + (b.z - a.z) * k,
    );
    frog.rotation.set(
      k > 0 && k < 1 ? 0.5 - k : 0,
      Math.atan2(-(b.x - a.x), -(b.z - a.z)),
      0,
      'YXZ',
    );
    frog.scale.set(
      1.25 * swell,
      1.25 * (k > 0 && k < 1 ? 0.85 : 2 - swell),
      1.25 * (k > 0 && k < 1 ? 1.25 : 1),
    );
  }

  // -------------------------------------------------------------------- race

  private race(dt: number, me: boolean) {
    const { boats, data, s, wind, mouth } = this;
    const you = boats[0]!;
    this.time += dt;
    const gust = Math.max(
      0,
      Math.sin(this.time * 0.53) + 0.5 * Math.sin(this.time * 1.27),
    );
    wind.x = 0.24 * gust;
    wind.z = 0.12 * gust * Math.sin(this.time * 0.21);
    // Mouths.
    you.mx = mouth.x;
    you.mz = mouth.z;
    const was = you.empty;
    breathe(you, me && this.blowing, dt);
    if (you.empty && !was) {
      fxPlay('fx-societyweek-inhale');
      this.words.say('Breathe!', 'bad', 1);
    }
    for (let i = 1; i < boats.length; i += 1)
      if (!boats[i]!.place)
        steer(
          boats[i]!,
          data.puddles.boats[i - 1]!.pace * this.band(boats[i]!),
          dt,
          i * 2.1,
        );
      else boats[i]!.blows = false;
    for (const b of boats)
      for (const from of boats) blow(b, from, from === you ? FORCE : RIVAL, dt);
    this.jump(dt);
    boats.forEach((b, i) => {
      const dry = b.sunk > 0;
      float(b, wind, dt);
      const leaf = LEAVES[this.frog.side as 0 | 1];
      if (b.sunk <= 0) against(b, leaf.x, leaf.z, leaf.r + 0.12);
      const at = this.frame.world(b.x, 0.05, b.z);
      if (b.bump > 0.22) {
        fxPlay('fx-societyweek-bump', {
          at,
          gain: Math.min(1.2, b.bump * 1.5),
        });
        this.ring(b.x, b.z, 0.25);
        if (i === 0 && b.bump > 0.45)
          this.tell('stone', data.puddles.says.stone);
      }
      if (!dry && b.sunk > 0) {
        fxPlay('fx-societyweek-plop', { at, rate: 0.7, gain: 1.4 });
        this.ring(b.x, b.z, 0.5);
        if (i === 0) this.words.say(s.pick(data.puddles.says.drain), 'bad', 2);
      }
      if (!b.place && b.way >= FINISH) {
        b.place = ++this.placed;
        fxPlay('fx-radio-applause', { gain: i ? 0.35 : 0.9, at });
        const a = this.people[i % this.people.length]!;
        this.acting.play(a, 'crowd.cheer', 3);
        if (i)
          this.words.say(
            `${data.puddles.boats[i - 1]!.name} is through`,
            'plain',
          );
      }
    });
    for (let i = 0; i < boats.length; i += 1)
      for (let k = 0; k < i; k += 1) meet(boats[i]!, boats[k]!);
    // What one sees and hears of it.
    const v = Math.hypot(you.vx, you.vz);
    this.went += v * dt;
    if (this.went > 0.22 && you.sunk <= 0) {
      this.went = 0;
      this.ring(
        you.x + Math.sin(you.yaw) * 0.12,
        you.z + Math.cos(you.yaw) * 0.12,
        0.2 + v * 0.1,
      );
    }
    boats.forEach((b, i) => {
      if (b.blows && (i === 0 || s.random() < 0.5)) this.puff(b);
    });
    this.breath.set({
      gain: you.blows ? 0.9 : 0,
      rate: 0.9 + 0.25 * you.breath,
    });
    this.lap.set({ gain: 0.7 });
    this.gurgle.set({
      gain: 0.9,
      at: this.frame.world(DRAIN.x, 0, DRAIN.z),
      ref: 0.8,
    });
  }
  /** The others wait a little for somebody who is behind, and hurry after a leader. */
  private band(b: Boat): number {
    const gap = b.way - this.boats[0]!.way;
    return Math.max(0.72, Math.min(1.16, 1 - gap * 0.045));
  }

  private puff(b: Boat) {
    const o = this.puffs[this.puffAt]!;
    this.puffAt = (this.puffAt + 1) % PUFFS;
    const dx = b.x - b.mx,
      dz = b.z - b.mz;
    const d = Math.hypot(dx, dz) || 1;
    const r = this.s.random() - 0.5;
    o.x = b.mx;
    o.y = 0.07 + r * 0.03;
    o.z = b.mz;
    o.dx = (dx / d + r * 0.4) * 2.6;
    o.dz = (dz / d - r * 0.4) * 2.6;
    o.t = 0;
  }

  private jump(dt: number) {
    const f = this.frog;
    if (f.wait > 0) {
      f.wait -= dt;
      if (f.wait <= 0) {
        const at = LEAVES[f.side as 0 | 1];
        fxPlay('fx-societyweek-frog', {
          at: this.frame.world(at.x, 0.1, at.z),
        });
        this.ring(at.x, at.z, 0.4);
      }
      return;
    }
    f.t += dt * 1.7;
    if (f.t < 1) return;
    f.side = 1 - f.side;
    f.t = 0;
    f.wait = 2.2 + this.s.random() * 2.2;
    // It lands, and everything near has a wave.
    const at = LEAVES[f.side as 0 | 1];
    fxPlay('fx-societyweek-splash', {
      at: this.frame.world(at.x, 0, at.z),
      gain: 0.8,
    });
    this.ring(at.x, at.z, 0.6);
    this.ring(at.x, at.z, 1.05);
    for (const b of this.boats) {
      const dx = b.x - at.x,
        dz = b.z - at.z;
      const d = Math.hypot(dx, dz);
      if (d > 1.4 || b.sunk > 0) continue;
      const k = (1 - d / 1.4) * 0.95;
      b.vx += (dx / Math.max(d, 0.1)) * k;
      b.vz += (dz / Math.max(d, 0.1)) * k;
      b.spin += (this.s.random() - 0.5) * 6 * k;
      if (b === this.boats[0]) this.tell('frog', this.data.puddles.says.frog);
    }
  }
  private tell(what: string, list: readonly string[]) {
    if (this.said.has(what)) return;
    this.said.add(what);
    this.words.say(this.s.pick(list), 'plain', 2.2);
  }

  private film() {
    const { eye, look, ahead, view, s } = this;
    const you = this.boats[0]!;
    let fov = 54,
      rate = 3.2;
    const bit = stream[Math.min(LAST, Math.round((you.way + 0.55) / STEP))]!;
    if (view === 'card') {
      const t = s.clock * 0.16;
      const [x, z] = pointAt(START + 0.5);
      eye.set(x + 1.5 + 0.35 * Math.sin(t), 0.5, z + 1.05 + 0.2 * Math.cos(t));
      look.set(x - 0.35, 0.08, z - 0.35);
      fov = 46;
      aside(eye, look, 0.42);
    } else if (view === 'race') {
      const k = Math.min(1, this.dt * 2.6);
      ahead.x += (you.x - ahead.x) * Math.min(1, this.dt * 6);
      ahead.z += (you.z - ahead.z) * Math.min(1, this.dt * 6);
      this.way.x += (bit.dx - this.way.x) * k;
      this.way.z += (bit.dz - this.way.z) * k;
      const n = Math.hypot(this.way.x, this.way.z) || 1;
      const dx = this.way.x / n,
        dz = this.way.z / n;
      eye.set(ahead.x - dx * 1.35, 0.86, ahead.z - dz * 1.35);
      look.set(ahead.x + dx * 0.62, 0.02, ahead.z + dz * 0.62);
      rate = 9;
      fov = 58;
    } else {
      this.endFor += this.dt;
      const [x, z] = pointAt(FINISH - 0.1);
      const t = Math.min(1, this.endFor / 5);
      const b = stream[Math.round(FINISH / STEP)]!;
      eye.set(
        x - b.dx * (1.9 + t * 0.5) + b.dz * 0.5,
        0.45 + t * 0.4,
        z - b.dz * (1.9 + t * 0.5) - b.dx * 0.5,
      );
      look.set(x + b.dx * 0.6, 0.42 + t * 0.25, z + b.dz * 0.6);
      fov = 54;
      rate = 2.5;
    }
    const [ax, ay, az] = this.frame.at;
    eye.x += ax;
    eye.y += ay;
    eye.z += az;
    look.x += ax;
    look.y += ay;
    look.z += az;
    this.mouse.film(
      this.dt,
      { at: eye, look, fov },
      rate,
      view === 'race' ? 0.85 : 0,
    );
  }
  private readonly way = { x: 1, z: 0 };

  // ------------------------------------------------------------------ script

  *play_(): Script {
    const { s, data, boats } = this;
    const you = boats[0]!;
    s.goal = 'Four boats, one puddle';
    yield; // the card
    const b = stream[Math.round(START / STEP)]!;
    Object.assign(this.way, { x: b.dx, z: b.dz });
    Object.assign(this.ahead, { x: you.x, z: you.z });
    this.view = 'race';
    s.goal = 'Put your mouth behind the white boat';
    for (let i = 3; i > 0; i -= 1) {
      this.words.say(String(i), 'plain', 0.8);
      fxPlay('go-tick', { gain: 0.7 });
      yield* s.wait(0.85);
    }
    this.words.say(s.pick(data.puddles.says.go), 'good', 2.2);
    fxPlay('fx-societyweek-whistle');
    let after = 0;
    while (!you.place && after < PATIENCE * 2 && this.time < LONGEST) {
      const dt = Math.min(0.05, yield);
      this.race(dt, true);
      if (this.placed >= 3) after += dt;
      s.goal = this.advice();
    }
    // The race goes on behind the finish for a moment.
    this.blowing = false;
    const place = this.place();
    this.view = 'end';
    s.goal = place === 1 ? 'You won the puddle' : 'Everybody is wet';
    this.words.say(
      s.pick(place === 1 ? data.puddles.says.win : data.puddles.says.lose),
      place === 1 ? 'good' : 'plain',
      3.5,
    );
    if (place === 1) fxPlay('fx-societyweek-wah', { gain: 0.8 });
    this.acting.play(
      this.nimra,
      place === 1 ? 'crowd.cheer' : 'crowd.applaud',
      4.5,
    );
    for (const a of this.people)
      this.acting.play(
        a,
        s.pick(['crowd.applaud', 'social.laughHand']),
        4,
        s.random(),
      );
    yield* this.drift(4.8);
    missionDone();
    const stars = place === 1 ? 3 : place === 2 ? 2 : 1;
    const seconds = Math.round(this.time * 10) / 10;
    const words = ['First', 'Second', 'Third', 'Last'][place - 1]!;
    return {
      summary:
        place === 1
          ? `First, after ${seconds} seconds. Your homework finally got somewhere.`
          : `${words}, after ${seconds} seconds. The boat is mostly soup now.`,
      score: { place, seconds, stars },
      details: boats
        .map((q, i) => ({
          name: i ? data.puddles.boats[i - 1]!.name : 'You',
          place: q.place || 4,
          way: q.way,
        }))
        // Two may still be on their way: the nearer one is before the other.
        .sort((a, c) => a.place - c.place || c.way - a.way)
        .map((q, i) => `${i + 1}. ${q.name}`),
    };
  }
  private *drift(seconds: number): Step {
    for (let t = 0; t < seconds;) {
      const dt = Math.min(0.05, yield);
      t += dt;
      const { time } = this;
      this.race(dt, false);
      this.time = time;
    }
  }

  private advice(): string {
    const you = this.boats[0]!;
    if (you.sunk > 0) return 'The drain had it. It comes up again';
    if (you.empty) return 'Let go and breathe in';
    const near = (x: number, z: number, r: number) =>
      Math.hypot(you.x - x, you.z - z) < r;
    if (near(DRAIN.x, DRAIN.z, 1.5)) return 'Keep away from the drain';
    if (
      near(LEAVES[0].x, LEAVES[0].z, 1.4) ||
      near(LEAVES[1].x, LEAVES[1].z, 1.4)
    )
      return 'Wait until the frog has jumped, then blow';
    if (you.breath < 0.3) return 'Breathe in between';
    return 'Hold the button behind the boat and blow it on';
  }

  // --------------------------------------------------------------------- hud

  /** A good place for the mouth in the picture (−1…1), for tests. */
  private onScreen(): string[] {
    if (this.view !== 'race' || !this.s.drawn) return [];
    const you = this.boats[0]!;
    const [x, z] = pointAt(you.way + 0.7);
    const dx = x - you.x,
      dz = z - you.z;
    const d = Math.hypot(dx, dz) || 1;
    const p = new Vector3(
      ...this.frame.world(
        you.x - (dx / d) * 0.36,
        LEVEL,
        you.z - (dz / d) * 0.36,
      ),
    ).project(this.mouse.camera);
    return [p.x.toFixed(3), p.y.toFixed(3)];
  }

  private place(): number {
    const you = this.boats[0]!;
    return (
      you.place ||
      1 +
        this.boats.filter((b) => b !== you && (b.place || b.way > you.way))
          .length
    );
  }
  score() {
    return `Place ${this.place()} of 4`;
  }
  status() {
    const left = Math.max(0, FINISH - this.boats[0]!.way);
    return this.view === 'card'
      ? 'After the rain'
      : `${left.toFixed(0)} m to the string · ${this.time.toFixed(0)} s`;
  }
  keys(): ReturnType<Club['keys']> {
    if (this.view !== 'race' || this.boats[0]!.sunk > 0) return [];
    return [
      ['Mouse', 'mouth behind the boat'],
      ['Hold click', 'blow'],
      ['Let go', 'breathe in'],
    ];
  }
  world(): WorldHud {
    const you = this.boats[0]!;
    return {
      meters: [
        {
          label: 'Breath',
          value: you.breath,
          tone: you.empty ? 'bad' : you.breath < 0.3 ? 'warn' : 'good',
          note: you.empty ? 'breathe!' : '',
        },
      ],
      ...(this.words.now ? { flash: this.words.now } : {}),
      low: true,
      state: [
        this.view,
        you.way.toFixed(1),
        this.placed,
        you.sinks,
        you.x.toFixed(2),
        you.z.toFixed(2),
        ...this.onScreen(),
      ].join(' '),
    };
  }
}

const triple = ([x, z]: readonly [number, number]): [
  number,
  number,
  number,
] => [x, 0, z];

/** Hangs down from its upper edge, or (`side`) stands out from a pole. */
function triangle(w: number, h: number, side = false) {
  const g = new BufferGeometry();
  g.setAttribute(
    'position',
    new BufferAttribute(
      new Float32Array(
        side
          ? [
              0,
              h / 3,
              0,
              0,
              -h / 3,
              0,
              w,
              0,
              0,
              0,
              h / 3,
              0.001,
              w,
              0,
              0.001,
              0,
              -h / 3,
              0.001,
            ]
          : [
              -w / 2,
              0,
              0,
              0,
              -h,
              0,
              w / 2,
              0,
              0,
              -w / 2,
              0,
              0.001,
              w / 2,
              0,
              0.001,
              0,
              -h,
              0.001,
            ],
      ),
      3,
    ),
  );
  g.setAttribute('uv', new BufferAttribute(new Float32Array(12), 2));
  g.computeVertexNormals();
  return g;
}

/** A folded boat, 30 cm long, on the water at y = 0; its bow looks to −z. */
function boat() {
  const at: number[] = [],
    uv: number[] = [];
  const add = (...p: (readonly [number, number, number])[]) => {
    for (const q of p) {
      at.push(...q);
      uv.push(0.25 + q[0] * 1.8 + q[1] * 0.4, 0.5 + q[2] * 2.6);
    }
  };
  const bow = [0, 0.1, -0.17] as const,
    stern = [0, 0.1, 0.17] as const,
    keelF = [0, 0, -0.07] as const,
    keelB = [0, 0, 0.07] as const,
    top = [0, 0.2, 0] as const;
  for (const s of [-1, 1]) {
    const rim = [s * 0.066, 0.062, 0] as const;
    // One side of the hull, from bow to stern.
    add(bow, keelF, rim);
    add(keelF, keelB, rim);
    add(keelB, stern, rim);
    // The sail stands in it like a small tent.
    const f = [s * 0.02, 0.035, -0.1] as const,
      q = [s * 0.02, 0.035, 0.1] as const;
    add(top, f, q);
    add(f, [0, 0.03, -0.12], q);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.computeVertexNormals();
  return g;
}

/** Small waves as heights; the edges meet. */
function ripples(): CanvasTexture {
  const n = 128;
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const g = c.getContext('2d');
  if (g) {
    const d = g.createImageData(n, n);
    for (let y = 0; y < n; y += 1)
      for (let x = 0; x < n; x += 1) {
        const u = (x / n) * Math.PI * 2,
          v = (y / n) * Math.PI * 2;
        const h =
          Math.sin(u * 2 + Math.sin(v) * 1.4) +
          Math.sin(v * 3 + Math.sin(u * 2) * 1.1) +
          0.6 * Math.sin(u * 5 - v * 4) +
          0.4 * Math.sin(u * 7 + v * 6);
        const k = 128 + h * 34;
        d.data.set([k, k, k, 255], (y * n + x) * 4);
      }
    g.putImageData(d, 0, 0);
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}
