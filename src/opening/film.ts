import * as THREE from 'three';
import { clearFx, lookTo } from '../fx/screen';
import type { MiniGameContext, MiniGameHud, Session } from '../minigames/types';
import type { Vec3 } from '../minigames/types';
import { pretendNow } from '../minigames/world/conditions';
import { placeAt } from '../minigames/world/data';
import { freeTree } from '../minigames/world/flow';
import { kiteShape, paper } from '../minigames/world/kites/paper';
import { ground, pointAlong, walk, wayLength } from '../minigames/world/routes';
import { actFor } from '../realism/acts';
import type { ActName } from '../realism/acts';
import { HeldThings } from '../realism/held';
import { loadClips } from '../realism/people';
import type { MotionInput } from '../realism/people-motion';
import { loadVehicle, PAINT } from '../realism/vehicles';
import { useAppStore } from '../state/app-store';
import { FOV } from '../state/camera-store';
import { walkMap } from '../state/npc-store';
import { usePictureStore } from '../state/picture-store';
import { usePlayerStore } from '../state/player-store';
import { DEFAULT_AVATAR } from '../systems/save';
import { skinOf } from '../systems/wardrobe';
import { FAIR } from '../systems/weather';
import { loadedCampus } from '../world/campus';
import { CharacterRig } from '../world/character-mesh';
import { outdoorBaseAt } from '../world/interiors';
import { faces, wearOwnFace } from '../world/own-figure';
import { closeCut, loadCut } from './cards';
import type { CardId } from './cards';
import { CAST } from './cast';
import type { Figure, Role } from './cast';
import { edged, photograph } from './cutout';
import {
  clamp,
  clean,
  CREAM,
  flood,
  GOLD,
  H,
  INK,
  mix,
  paperOf,
  PINK,
  pop,
  rush,
  say,
  slide,
  soft,
  TEAL,
  VIOLET,
  W,
  yawTo,
} from './kit';
import type { Cut, Pen } from './kit';
import { lineOf, openingData } from './places';
import type { Line } from './places';
import { mouthOf } from './roll';
import { makeRoom } from './room';
import type { Classroom } from './room';
import { link, openingSeen, PROXY, useOpeningStore } from './store';
import { clockAt, filmOf, shotAt } from './timeline';
import type { Film, ShotId } from './timeline';

// "PROXY!": the attendance is called, one is missing, and that one runs over the whole
// campus: the player's own figure. The film follows the clock of the sound; what each
// shot shows is a function of its time. Until everything is there and was drawn once, it
// waits behind the roll call.

/** Everything the film shows is here within this time, or it goes on without it (ms). */
const WAIT_MS = 45_000,
  /** The own picture may need this long (ms). */
  FACE_MS = 6000,
  /** Esc: the picture is black after so many seconds. */
  GONE = 0.22,
  /** Stops of a figure before the first picture of a shot: everybody is in the middle of it. */
  BEFORE = 6;
const HERO_ACTS: ActName[] = [
    'fight.hands',
    'fight.stagger',
    'photo.call',
    'crowd.ohNo',
  ],
  ACTS: ActName[] = [
    ...HERO_ACTS,
    'fight.stop',
    'crowd.cheer',
    'crowd.applaud',
    'social.laughHand',
    'social.waveFar',
    'social.explain',
    'social.explainOne',
    'social.belly',
    'social.clap',
    'social.folded',
    'photo.point',
    'cafe.tell',
  ];

class Actor {
  readonly rig: CharacterRig;
  private readonly m: MotionInput = { state: 'idle', distance: 0, dt: 0 };
  private readonly eyes = new THREE.Vector3();
  constructor(parent: THREE.Object3D, look: Figure) {
    const a = { ...DEFAULT_AVATAR, ...look };
    this.rig = new CharacterRig(a.body, a);
    this.rig.group.visible = false;
    this.rig.group.rotation.order = 'YXZ';
    parent.add(this.rig.group);
  }
  /** Feet here, facing yaw (0 looks to -Z). */
  pose(
    at: readonly number[],
    yaw: number,
    dt: number,
    state: MotionInput['state'],
    metres = 0,
    lean = 0,
    act?: ActName,
    actTime?: number,
  ) {
    const { group } = this.rig,
      { m } = this;
    group.visible = true;
    group.position.set(at[0]!, at[1]!, at[2]!);
    group.rotation.set(-lean, yaw, 0);
    m.state = state;
    m.distance = metres;
    m.dt = dt;
    m.act = act;
    m.actTime = actTime;
    m.seat = state === 'sit' ? 0.45 : undefined;
    this.rig.move(m);
  }
  look(at: readonly number[] | undefined) {
    this.rig.lookAt = at && this.eyes.set(at[0]!, at[1]!, at[2]!);
  }
}

type Draw = (u: number, dt: number, k: number, g: Pen | undefined) => void;
const oh = (u: number) => Math.min(0.7, 0.3 + u);
/** A hit that shakes the camera, `u` seconds ago (m). */
const jolt = (u: number, big = 1) =>
  u < 0 ? 0 : Math.exp(-u * 9) * Math.sin(u * 70) * 0.05 * big;

export class Proxy implements Session {
  readonly freeMovement = false;
  readonly ownsCamera = true;
  quit = false;
  private readonly root = new THREE.Group();
  private readonly undo: (() => void)[] = [];
  private readonly film: Film;
  private readonly she: boolean;
  private readonly hero: Actor;
  private readonly cast: Record<Role, Actor>;
  private readonly everyone: Actor[];
  private readonly held: HeldThings;
  private readonly props: THREE.Object3D[] = [];
  private readonly kites: THREE.Mesh[];
  private readonly ball: THREE.Mesh;
  private readonly bat: THREE.Mesh;
  private readonly cup: THREE.Mesh;
  private car: THREE.InstancedMesh | undefined;
  private room: Classroom | undefined;
  private readonly cuts = new Map<CardId, Cut>();
  private own: Cut | undefined;
  private readonly lane: Line;
  private readonly armLine: Line;
  private readonly crossing: Vec3;
  private readonly pitch: Vec3;
  private readonly class: Vec3;
  private readonly way: Vec3[];
  private readonly wayLong: number;
  private readonly draws: Record<ShotId, Draw>;
  private readonly floors = new Map<number, number>();
  private readonly hand = new THREE.Matrix4();
  private readonly began = performance.now();
  private things = false;
  private gone = false;
  /** So many shots were drawn behind the roll call. */
  private tried = 0;
  private bright = 0;
  private shot = -1;
  private last = 0;
  private leaving = -1;
  private readonly aimAt = new THREE.Vector3();

  constructor(private readonly ctx: MiniGameContext) {
    this.root.name = 'opening';
    ctx.scene.add(this.root);
    const { campus } = loadedCampus,
      app = useAppStore.getState(),
      avatar = app.profile?.avatar ?? DEFAULT_AVATAR,
      spawn = app.spawn!,
      home: Vec3 = [...spawn.position];
    this.she = avatar.body === 'female';
    this.film = filmOf(avatar.body);
    this.undo.push(
      pretendNow({ minutes: 8 * 60, weather: FAIR, hold: true, empty: true }),
    );
    const { mode, setMode } = usePlayerStore.getState();
    setMode('first');
    this.undo.push(() => {
      usePlayerStore.getState().setMode(mode);
      const camera = this.lens(FOV.first);
      camera.up.set(0, 1, 0);
      if (this.bright && this.ctx.renderer)
        this.ctx.renderer.toneMappingExposure = this.bright;
      ctx.player.teleport(home);
      ctx.player.setYaw(spawn.yaw);
      clearFx(0);
      useOpeningStore.getState().end();
    });

    const at = (p: Parameters<typeof placeAt>[1]) => placeAt(campus, p);
    this.lane = lineOf(campus, openingData.lane);
    this.armLine = lineOf(campus, openingData.arm);
    const on = ([x, , z]: Vec3): Vec3 => [x, this.floor(x, z), z];
    this.crossing = on(at(openingData.crossing));
    this.pitch = on(at(openingData.ground));
    const [cx, , cz] = at(openingData.classroom);
    // The floor lies over the grass.
    this.class = [cx, this.floor(cx, cz) + 0.35, cz];
    const stops = openingData.door.map((p) => on(at(p)));
    this.way = stops.slice(1).flatMap((to, i) => {
      const w = walk(walkMap.query!, stops[i]!, to) ?? [stops[i]!, to];
      return i ? w.slice(1) : w;
    });
    this.wayLong = wayLength(this.way);

    this.hero = new Actor(this.root, avatar);
    this.undo.push(
      wearOwnFace(this.hero.rig, this.hero.rig.person, skinOf(avatar)),
    );
    this.cast = Object.fromEntries(
      Object.entries(CAST).map(([role, look]) => [
        role,
        new Actor(this.root, look),
      ]),
    ) as Record<Role, Actor>;
    this.everyone = [this.hero, ...Object.values(this.cast)];
    this.held = new HeldThings(this.root);
    this.undo.push(() => {
      this.held.dispose();
      for (const { rig } of this.everyone) {
        rig.group.removeFromParent();
        rig.dispose();
      }
    });

    this.ball = this.prop(new THREE.SphereGeometry(0.037, 24, 16), 0xa3141c);
    this.ball.add(
      this.mesh(new THREE.TorusGeometry(0.037, 0.0028, 6, 40), 0xfff2dd),
    );
    this.cup = this.prop(
      new THREE.LatheGeometry(
        [
          [0, 0],
          [0.027, 0],
          [0.037, 0.085],
          [0.034, 0.085],
          [0.025, 0.01],
        ].map(([x, y]) => new THREE.Vector2(x, y)),
        24,
      ),
      0xfff6e5,
    );
    const tea = this.mesh(new THREE.CircleGeometry(0.033, 20), 0xa8652e);
    tea.rotation.x = -Math.PI / 2;
    tea.position.y = 0.072;
    this.cup.add(tea);
    this.cup.scale.setScalar(1.35);
    this.bat = this.prop(
      new THREE.BoxGeometry(0.108, 0.56, 0.04).translate(0, -0.52, 0),
      0xd9b27a,
    );
    this.bat.add(
      this.mesh(
        new THREE.CylinderGeometry(0.017, 0.017, 0.3, 10).translate(0, -0.1, 0),
        0x1f4fc4,
      ),
    );
    this.kites = ['halves', 'patch', 'eye', 'night'].map((n) => {
      const m = new THREE.Mesh(kiteShape(), paper(n));
      m.castShadow = true;
      return this.add(m);
    });
    this.draws = this.shots();
    void this.load().catch((error: unknown) => {
      console.warn('The opening goes on without some of its things:', error);
      this.things = true;
    });
  }

  // ---- things

  private mesh(shape: THREE.BufferGeometry, color: number): THREE.Mesh {
    const m = new THREE.Mesh(
      shape,
      new THREE.MeshStandardMaterial({ color, roughness: 0.45 }),
    );
    m.castShadow = true;
    return m;
  }
  private add<T extends THREE.Object3D>(o: T): T {
    o.visible = false;
    this.root.add(o);
    this.props.push(o);
    return o;
  }
  private prop(shape: THREE.BufferGeometry, color: number) {
    return this.add(this.mesh(shape, color));
  }

  private async load() {
    const [clips, vehicle, room] = await Promise.all([
      loadClips(),
      loadVehicle('hatch'),
      makeRoom(),
      ...(['guard', 'mali', 'girls', 'bat', 'chai'] as const).map(
        async (id) => {
          // Without its picture a card still has its name and its voice.
          const cut = await loadCut(id).catch(() => undefined);
          if (cut && this.gone) closeCut(cut);
          else if (cut) this.cuts.set(id, cut);
        },
      ),
    ]);
    const car = new THREE.InstancedMesh(vehicle.geometry, vehicle.material, 1);
    if (this.gone) {
      room.dispose();
      freeTree(room.group);
      vehicle.geometry.dispose();
      vehicle.material.dispose();
      car.dispose();
      return;
    }
    car.setMatrixAt(0, new THREE.Matrix4());
    car.setColorAt(0, new THREE.Color(PAINT.red));
    car.castShadow = car.receiveShadow = true;
    car.frustumCulled = false;
    this.car = this.add(car);
    room.group.position.set(...this.class);
    this.room = room;
    this.add(room.group);
    this.undo.push(() => room.dispose());
    const all = () => ACTS.map((a) => actFor(a, clips)).every(Boolean);
    while (!this.gone && !all()) await new Promise((go) => setTimeout(go, 80));
    this.things = true;
  }

  // ---- places

  private floor(x: number, z: number): number {
    const key = Math.round(x * 20) * 100_003 + Math.round(z * 20);
    let y = this.floors.get(key);
    if (y === undefined) {
      const base = outdoorBaseAt(x, z);
      y = ground(walkMap.query!, [x, base + 0.3, z], 0.6)?.[1] ?? base + 0.1;
      this.floors.set(key, y);
    }
    return y;
  }
  /** `d` metres along a line and `side` to the right of it. */
  private at(line: Line, d: number, side: number): Vec3 {
    const x = line.from[0] + line.ahead[0] * d + line.right[0] * side,
      z = line.from[1] + line.ahead[1] * d + line.right[1] * side;
    return [x, this.floor(x, z), z];
  }
  /** The paths from the gate to the fountain, flowers between them. */
  private on(d: number, side: number) {
    return this.at(this.lane, d, side);
  }
  /** The paved way through the court. */
  private arm(d: number, side: number) {
    return this.at(this.armLine, d, -side);
  }
  /** From the gate, to the east, up and to the south (m). */
  private gate(x: number, y: number, z: number): Vec3 {
    return [this.lane.from[0] + x, y, this.lane.from[1] + z];
  }
  private in(x: number, z: number, y = 0): Vec3 {
    const [a, b, c] = this.class;
    return [a + x, b + y, c + z];
  }

  // ---- camera and people

  private lens(fov: number): THREE.PerspectiveCamera {
    const camera = this.ctx.camera as THREE.PerspectiveCamera;
    // Made for 16 to 9: on a narrow window nobody is cut off at the sides.
    const { aspect } = camera,
      wide = 16 / 9,
      is =
        aspect < wide && this.shot >= 0
          ? (2 *
              Math.atan(
                (Math.tan((fov * Math.PI) / 360) * wide) / Math.max(1, aspect),
              ) *
              180) /
            Math.PI
          : fov;
    if (camera.fov !== undefined && Math.abs(camera.fov - is) > 0.001) {
      camera.fov = is;
      camera.updateProjectionMatrix();
    }
    return camera;
  }
  private aim(
    eye: readonly number[],
    to: readonly number[],
    fov = 50,
    roll = 0,
  ) {
    const camera = this.lens(fov);
    camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    camera.position.set(eye[0]!, eye[1]!, eye[2]!);
    camera.lookAt(this.aimAt.set(to[0]!, to[1]!, to[2]!));
  }
  private run(p: Vec3, yaw: number, speed: number, dt: number, lean = 0.1) {
    this.hero.pose(p, yaw, dt, 'run', speed * dt, lean);
  }
  /** `hold`: seconds into the act, for what is done once and must stay. */
  private does(
    who: Actor | Role,
    p: readonly number[],
    yaw: number,
    dt: number,
    act?: ActName,
    hold?: number,
  ) {
    const a = typeof who === 'string' ? this.cast[who] : who;
    a.pose(p, yaw, dt, 'idle', 0, 0, act, hold);
  }
  /** These stand beside the way and look after the runner. */
  private others(
    list: readonly (readonly [Role, Vec3, ActName])[],
    to: readonly number[],
    dt: number,
  ) {
    for (const [who, p, act] of list) {
      this.does(who, p, yawTo(p, to), dt, act);
      this.cast[who].look([to[0]!, to[1]! + 1.5, to[2]!]);
    }
  }
  private give(who: Actor, thing: THREE.Object3D, tilt = 0) {
    if (!who.rig.grip('r', this.hand)) return;
    thing.position.setFromMatrixPosition(this.hand);
    thing.rotation.set(tilt, who.rig.group.rotation.y, 0);
    thing.visible = true;
  }
  private hide() {
    for (const a of this.everyone) a.rig.group.visible = false;
    for (const o of this.props) o.visible = false;
  }
  private inClass(on: boolean) {
    if (this.room) this.room.group.visible = on;
  }

  // ---- the shots

  /** GTA-like: paper, person, name, what they say. */
  private card(
    id: CardId,
    name: string,
    job: string,
    line: string,
    a: string,
    b: string,
    /** To the left of the middle. */
    aside = 270,
  ): Draw {
    return (u, _dt, _k, g) => {
      if (!g) return;
      const s = this.film.shots[this.shot],
        open =
          s?.says !== undefined && mouthOf(s.says, u - (s.word ?? 0)) > 0.35;
      paperOf(g, a, b, u, 330, 420);
      const cut = this.cuts.get(id);
      if (cut) slide(g, cut, u, open, -aside);
      const k = pop((u - 0.08) / 0.2),
        k2 = pop((u - 0.12) / 0.2);
      say(g, name, mix(1700, 900, k), 270, {
        size: name.length > 11 ? 92 : 116,
        fill: CREAM,
        edge: INK,
        wide: 20,
        drop: INK,
        turn: -0.05,
      });
      say(g, job, mix(1700, 900, k), 362, {
        size: 30,
        font: '700',
        fill: INK,
        turn: -0.05,
      });
      if (u < 0.12) return;
      g.save();
      g.translate(880, 480);
      g.rotate(-0.05);
      g.scale(k2, k2);
      g.font = '46px "Protest Strike"';
      const w = g.measureText(line).width + 56;
      g.fillStyle = INK;
      g.fillRect(-w / 2 + 8, -34, w, 84);
      g.fillStyle = CREAM;
      g.fillRect(-w / 2, -42, w, 84);
      g.restore();
      say(g, line, 880, 482, { size: 46, fill: INK, turn: -0.05, scale: k2 });
    };
  }

  /** The seated class and Sir. `stare`: everybody looks there. */
  private klass(dt: number, stare: Vec3, act?: ActName) {
    const seats = this.room?.seats;
    if (!seats) return;
    this.inClass(true);
    SITTERS.forEach(([who, n]) => {
      const [x, z] = seats[n]!;
      this.cast[who].pose(this.in(x, z), 0, dt, 'sit');
      this.cast[who].look(stare);
    });
    const p = this.in(1.7, 1);
    this.does('sir', p, yawTo(p, this.in(-3.2, 1.8)), dt, act);
    this.cast.sir.look(stare);
  }

  private shots(): Record<ShotId, Draw> {
    const { lane, armLine } = this,
      forward = lane.yaw,
      armYaw = armLine.yaw,
      [ax, az] = lane.ahead;
    /** The camera runs in front of the hero. */
    const front = (
      d: number,
      v: number,
      dt: number,
      side: number,
      far: number,
      y: number,
      fov: number,
      up: number,
      off: number,
    ) => {
      const p = this.on(d, side);
      this.run(p, forward, v, dt);
      const e = this.on(d + far, side + off);
      this.aim([e[0], p[1] + y, e[2]], [p[0], p[1] + up, p[2]], fov);
    };
    const fly = (t: number, sway: number, at: readonly Vec3[], k: number) =>
      this.kites.forEach((m, i) => {
        const a = t * sway + i * 2,
          p = at[i]!;
        m.visible = true;
        m.position.set(
          lane.from[0] + p[0] + k * 1.6 + Math.sin(a) * 0.45,
          p[1] + Math.cos(a) * 0.35,
          lane.from[1] + p[2],
        );
        m.rotation.set(
          0.25,
          Math.PI + 0.2 * Math.sin(a),
          0.38 * Math.sin(a * 1.35) + (i % 2 ? 0.3 : -0.33),
        );
      });
    const doorAt = () => this.in(-5.4, 1.65),
      stop = () => this.in(-1.9, 1.9),
      head = () => this.in(-1.9, 1.9, 1.55);

    return {
      leap: (u, dt, _k, g) => {
        const w = u < 0.95 ? u * 0.62 : 0.589 + (u - 0.95),
          d = mix(-1.6, 5.4, w / 1.14),
          h = Math.max(0, 2.75 * (1 - ((w - 0.17) / 0.42) ** 2)),
          p = this.on(Math.max(d, 0.6), 0),
          at: Vec3 = this.gate(
            ax * d - 0.2,
            h > 0 ? Math.max(p[1], 0.1 + h) : p[1],
            az * d,
          );
        this.hero.pose(
          at,
          forward,
          dt,
          'run',
          (h > 0 ? 2.9 : 6) * dt,
          h > 0 ? 0.25 : 0.12,
        );
        this.aim(
          this.gate(2.3, 0.75 + jolt(u, 2), 8.2),
          this.gate(
            (ax * d - 0.2) * 0.7,
            0.95 + h * 0.72 + jolt(u + 0.03, 2),
            az * d,
          ),
          46,
          -0.05,
        );
        const stand = this.gate(-1.5, 0, 4.4);
        stand[1] = this.floor(stand[0], stand[2]);
        this.does(
          'guard',
          stand,
          yawTo(stand, this.gate(1.2, 0, 3.6)),
          dt,
          'fight.stop',
          oh(u),
        );
        if (!g) return;
        rush(g, u, 1.2 * Math.exp(-u * 5));
        if (u < 0.09)
          flood(g, `rgba(255,246,229,${(1 - u / 0.09).toFixed(3)})`);
        if (u > 0.12)
          say(g, 'LATE!', 1000, 590, {
            size: 190,
            fill: GOLD,
            edge: INK,
            wide: 30,
            drop: INK,
            turn: -0.08,
            scale: pop((u - 0.12) / 0.2),
          });
      },
      guard: this.card(
        'guard',
        'BASHIR CHACHA',
        'GATE GUARD',
        'Beta… CARD?!',
        TEAL,
        '#3ccabd',
        345,
      ),
      // The face, then the whole garden.
      face: (u, dt, _k, g) => {
        front(7 + u * 6.4, 6.4, dt, 2.3, 2.5 - u * 0.4, 1.3, 42, 1.32, -0.55);
        this.does('guard', this.on(4.4, 1.2), forward, dt, 'photo.call');
        if (g) rush(g, u, 0.6);
      },
      garden: (u, dt, k, g) => {
        const p = this.on(6 + u * 6.6, 2.3);
        this.run(p, forward, 6.6, dt);
        const e = this.on(1.5 + u * 5.4, 2 - k * 1.4);
        this.aim(
          [e[0], e[1] + 1 + soft(k) * 4.6, e[2]],
          [p[0] + ax * 6, p[1] + 1.3 + k * 1.6, p[2] + az * 6],
          62,
          0.03,
        );
        this.others(
          [
            ['omar', this.on(19, 3.4), 'social.waveFar'],
            ['danish', this.on(20, 3.7), 'social.explain'],
            ['mina', this.on(17, -3.2), 'social.laughHand'],
            ['sana', this.on(18, -3.4), 'social.explain'],
          ],
          p,
          dt,
        );
        if (g) rush(g, u, 0.5);
      },
      roses: (u, dt, k, g) => {
        const h = Math.max(0, 1.15 * (1 - ((k - 0.5) / 0.32) ** 2)),
          q = this.on(14.4 + k * 1.6, mix(2.9, -2.9, k)),
          [rx, rz] = lane.right,
          dir = Math.atan2(-(rx * -5.1 + ax * 2.2), -(rz * -5.1 + az * 2.2));
        this.hero.pose(
          [q[0], Math.max(q[1], 0.25) + h, q[2]],
          dir,
          dt,
          'run',
          (h > 0.02 ? 2.9 : 5) * dt,
          0.15,
        );
        // Past the lamp in the flowers.
        const e = this.on(12.9, -0.55),
          m = this.on(16, mix(0.5, -0.6, k));
        this.aim([e[0], 0.85, e[2]], [m[0], 1.15 + h * 0.4, m[2]], 62, 0.05);
        const his = this.on(18.2, -1.9);
        this.does('mali', his, yawTo(his, q), dt, 'crowd.ohNo', oh(u));
        if (g) rush(g, u, 0.35);
      },
      mali: this.card(
        'mali',
        'MALI BABA',
        'KING OF THE FLOWERS',
        'NOT. THE. FLOWERS!',
        PINK,
        '#ff7d9b',
      ),
      crowd: (u, dt, _k, g) => {
        const p = this.on(19 + u * 6.8, -2.2),
          e = this.on(26.8 + u * 1.6, -2.9),
          m = this.on(23, -2);
        this.run(p, forward, 6.8, dt);
        this.aim(
          [e[0], e[1] + 1.25, e[2]],
          [mix(p[0], m[0], 0.4), p[1] + 1.25, mix(p[2], m[2], 0.4)],
          50,
        );
        this.others(
          [
            ['zoya', this.on(23.2, -1.05), 'social.laughHand'],
            ['hira', this.on(22.3, -0.95), 'photo.point'],
            ['bilal', this.on(22.4, -3.1), 'social.belly'],
            ['ali', this.on(21.2, -3.15), 'social.clap'],
          ],
          p,
          dt,
        );
        if (g) rush(g, u, 0.45);
      },
      girls: this.card(
        'girls',
        'ZOYA + HIRA',
        'SEEN IT. EVERY. DAY.',
        'Late again? Legend.',
        VIOLET,
        '#a77aff',
      ),
      // The cricket ball, slowly.
      ball: (u, dt, _k, g) => {
        const fast = u < 0.25 || u >= 1.25,
          slow = fast ? 1 : 0.3,
          w =
            u < 0.25
              ? u
              : u < 1.25
                ? 0.25 + (u - 0.25) * 0.3
                : 0.55 + (u - 1.25),
          [x, y, z] = this.pitch,
          p: Vec3 = [x - 2.2 + w * 5, y, z - 0.2],
          duck = soft((w - 0.24) / 0.14) * (1 - soft((w - 0.6) / 0.2));
        this.hero.pose(
          p,
          -Math.PI / 2,
          dt * slow,
          'run',
          6 * dt * slow,
          0.1 + duck * 0.75,
        );
        const b = (w - 0.42) * 17,
          { ball } = this;
        ball.visible = true;
        ball.scale.setScalar(1.7);
        ball.position.set(x + 0.55 - b * 0.03, y + 1.62 - b * 0.01, z + b);
        ball.rotation.set(w * 30, 0.5, w * 9);
        this.aim(
          [x + 1.2, y + 1.35, z + 3.6],
          [mix(p[0], x, 0.45), y + 1.3, z],
          46,
          0.04 * duck,
        );
        this.does(
          'danish',
          [x + 1.3, y, z - 7],
          Math.PI,
          dt * slow,
          'crowd.ohNo',
          oh(w),
        );
        this.give(this.cast.danish, this.bat, 0.5);
        this.others(
          [
            ['omar', [x - 1.7, y, z - 9], 'photo.point'],
            ['saad', [x + 3.4, y, z - 9.5], 'photo.call'],
          ],
          p,
          dt * slow,
        );
        if (g) rush(g, u, fast ? 0.6 : 0);
      },
      danish: this.card(
        'bat',
        'DANISH',
        'HITS SIXES. MOSTLY AT PEOPLE.',
        this.she ? 'Baji! BALL!' : 'Bhai! BALL!',
        GOLD,
        '#ffc65c',
      ),
      // A car, very near.
      car: (u, dt, _k, g) => {
        const [cx, y, cz] = this.crossing,
          at = (along: number, side: number): Vec3 => [
            cx + ax * along - lane.right[0] * side,
            y,
            cz + az * along - lane.right[1] * side,
          ],
          stands = 1 - (1 - clamp(u / 0.75)) ** 2,
          c = at(mix(11, 2.9, stands), 0.2),
          { car } = this,
          s = this.film.shots[this.shot];
        if (car) {
          car.visible = true;
          car.position.set(...c);
          car.rotation.set(
            0,
            Math.atan2(az, -ax) - 0.06,
            -0.035 * Math.sin(clamp((u - 0.2) / 0.9) * Math.PI),
          );
        }
        const off = (s?.long ?? 1.5) - 0.32,
          still = u >= 0.6 && u < off,
          go = u < 0.6 ? u : still ? 0.6 : 0.6 + u - off,
          p = at(0, 3.4 - go * 5.4);
        if (still)
          this.does(
            this.hero,
            p,
            yawTo(p, c),
            dt,
            'fight.hands',
            0.3 + u - 0.6,
          );
        else this.run(p, Math.atan2(-lane.right[0], -lane.right[1]), 5.8, dt);
        const e = at(-2.6, -3.1),
          f = at(1.6, 0.5);
        this.aim(
          [e[0], y + 1.05 + jolt(u - 0.7, 2), e[2]],
          [f[0], y + 0.95, f[2]],
          58,
          -0.05,
        );
        if (!g) return;
        rush(g, u, u < 0.6 ? 0.6 : 0);
        if (still)
          say(g, 'SORRY!', 930, 590, {
            size: 150,
            fill: CREAM,
            edge: INK,
            wide: 26,
            drop: PINK,
            turn: 0.06,
            scale: pop((u - 0.6) / 0.15),
          });
      },
      // One cup of chai changes its owner.
      chai: (u, dt, _k, g) => {
        const p = this.arm(3.5 + u * 6.4, -1.45),
          q = this.arm(7, -2.35),
          taken = u > 0.52;
        this.run(p, armYaw, 6.6, dt);
        this.does(
          'tipu',
          q,
          yawTo(q, this.arm(6.6, 0)),
          dt,
          taken ? 'fight.hands' : 'cafe.tell',
          taken ? 0.25 + u - 0.52 : undefined,
        );
        this.others(
          [
            ['bilal', this.arm(8.1, -2.5), 'social.belly'],
            ['ali', this.arm(5.2, -2.5), 'social.explain'],
          ],
          p,
          dt,
        );
        this.give(taken ? this.hero : this.cast.tipu, this.cup);
        const e = this.arm(10.8 + u * 0.7, -1.5),
          f = this.arm(5.6, -1.8);
        this.aim([e[0], e[1] + 1.4, e[2]], [f[0], f[1] + 1.2, f[2]], 50, -0.04);
        if (g) rush(g, u, 0.35);
      },
      tipu: this.card(
        'chai',
        'TIPU',
        'HAD CHAI. PAST TENSE.',
        'Oye! MERI CHAI!',
        '#de6a1c',
        '#ee8a45',
      ),
      kites: (u, dt, k, g) => {
        const p = this.on(24 + u * 7, 2.3);
        this.run(p, forward, 7, dt);
        this.aim(
          this.gate(6 + k * 2.4, 15 - k * 2.5, 9 + k * 5),
          this.gate(13, 7.5, 50),
          58,
          0.12 - k * 0.24,
        );
        fly(u, 1.3, KITES_OVER, k);
        this.others(
          [
            ['mina', this.on(28, -3), 'crowd.cheer'],
            ['sana', this.on(27, -3.4), 'crowd.applaud'],
            ['omar', this.on(33, 4), 'crowd.cheer'],
          ],
          p,
          dt,
        );
        if (g) rush(g, u, 0.3);
      },
      feet: (u, dt, _k, g) => {
        const d = this.wayLong * 0.2 + u * 7.2,
          a = pointAlong(this.way, d),
          e = pointAlong(this.way, d + 1.4).at,
          p = a.at;
        p[1] = this.floor(p[0], p[2]);
        this.run(p, a.yaw, 7.2, dt);
        this.give(this.hero, this.cup);
        this.aim(
          [e[0] + 0.5, p[1] + 0.22, e[2]],
          [p[0], p[1] + 0.35, p[2]],
          58,
          0.12,
        );
        if (g) rush(g, u, 0.8);
      },
      pant: (u, dt, _k, g) => {
        const d = this.wayLong * 0.35 + u * 7.2,
          a = pointAlong(this.way, d),
          b = pointAlong(this.way, d + 1.7);
        a.at[1] = this.floor(a.at[0], a.at[2]);
        this.run(a.at, a.yaw, 7.2, dt);
        this.give(this.hero, this.cup);
        this.aim(
          [b.at[0] + 0.3, a.at[1] + 1.5, b.at[2]],
          [a.at[0], a.at[1] + 1.45, a.at[2]],
          40,
          -0.08,
        );
        if (g) rush(g, u, 0.9);
      },
      cheer: (u, dt, _k, g) => {
        const d = 6.4 + u * 7.4,
          p = this.arm(d, 1.5);
        this.run(p, armYaw, 7.4, dt);
        this.give(this.hero, this.cup);
        const e = this.arm(d + 1.3, -2.1),
          f = this.arm(d + 0.1, 1.5);
        this.aim([e[0], e[1] + 1.25, e[2]], [f[0], f[1] + 1.1, f[2]], 54, 0.03);
        this.others(
          [
            ['zoya', this.arm(8, 2.5), 'crowd.applaud'],
            ['mina', this.arm(9, 2.55), 'crowd.cheer'],
            ['omar', this.arm(11, 2.5), 'crowd.cheer'],
            ['danish', this.arm(12, 2.55), 'photo.call'],
            ['ali', this.arm(13.2, 2.5), 'social.clap'],
          ],
          p,
          dt,
        );
        if (g) rush(g, u, 0.6);
      },
      // To the door, the last seconds.
      door: (u, dt, k, g) => {
        const d = this.wayLong - 9.5 + u * 7.4,
          a = pointAlong(this.way, d),
          b = pointAlong(this.way, d - 2.6),
          to = this.arm(31.7, -2.2);
        a.at[1] = this.floor(a.at[0], a.at[2]);
        this.run(a.at, a.yaw, 7.4, dt);
        this.give(this.hero, this.cup);
        this.aim(
          [b.at[0], a.at[1] + 1.75, b.at[2] + 0.5],
          [mix(a.at[0], to[0], 0.7), a.at[1] + 1.9, mix(a.at[2], to[2], 0.7)],
          mix(64, 48, k),
          0.04 * Math.sin(u * 14),
        );
        if (g) rush(g, u, 1);
      },
      burst: (u, dt, _k, g) => {
        const { room } = this;
        if (room)
          room.door.rotation.y =
            -1.75 * soft(u / 0.12) +
            0.12 * Math.sin(clamp(u - 0.12, 0, 0.6) * 24) * Math.exp(-u * 4);
        const k = 1 - (1 - clamp(u / 0.75)) ** 2.2,
          a = doorAt(),
          b = stop(),
          p: Vec3 = [mix(a[0], b[0], k), a[1], mix(a[2], b[2], k)];
        if (u < 0.3) this.run(p, -Math.PI / 2, 6.5, dt);
        else
          this.hero.pose(
            p,
            -Math.PI / 2 - 0.25,
            dt,
            'idle',
            0,
            -0.22 * (1 - soft((u - 0.5) / 0.3)),
            u > 0.8 ? 'photo.call' : 'fight.stagger',
          );
        this.give(this.hero, this.cup);
        this.klass(dt, head());
        this.aim(
          this.in(1.3 - u * 0.15, 2.75, 1.4 + jolt(u, 3)),
          [mix(p[0], b[0], 0.5), p[1] + 1.22, p[2]],
          50 - Math.min(u, 2.3) * 3,
          0.03,
        );
        if (!g) return;
        rush(g, u, Math.exp(-u * 5));
        if (u > 0.9)
          say(g, 'PRESENT, SIR!', W / 2, 610, {
            size: 150,
            fill: GOLD,
            edge: INK,
            wide: 28,
            drop: INK,
            turn: -0.04,
            scale: pop((u - 0.9) / 0.18),
          });
      },
      stare: (u, dt) => {
        this.klass(dt, head());
        this.does(this.hero, stop(), -Math.PI / 2 - 0.6, dt, 'photo.call');
        this.give(this.hero, this.cup);
        this.aim(
          this.in(-3.2 + u * 0.12, 0.75, 1.75),
          this.in(-0.4, 5, 1.05),
          56 - u * 2,
        );
      },
      sir: (u, dt, _k, g) => {
        this.klass(dt, head(), u > 0.3 ? 'social.explainOne' : 'social.folded');
        this.does(this.hero, stop(), -Math.PI / 2 - 0.3, dt);
        const p = this.in(1.7, 1, 1.45);
        this.aim(
          this.in(0.1 + u * 0.06, 1.55, 1.52),
          [p[0] + 0.05, p[1], p[2]],
          40 - u * 2,
        );
        if (!g || u < 0.45) return;
        g.fillStyle = INK;
        g.fillRect(-W, 536, W * 3, 110);
        say(g, 'This is the wrong class.', W / 2, 593, { size: 66 });
      },
      // The face of somebody who understands.
      oh: (u, dt) => {
        const hit = u > 0.25,
          b = stop();
        this.klass(dt, head());
        this.does(this.hero, b, -Math.PI / 2 - 0.35, dt, 'crowd.ohNo', oh(u));
        this.aim(
          this.in(hit ? -0.65 : -0.35, 2.35, 1.6),
          [b[0], b[1] + 1.52, b[2]],
          44,
        );
      },
      title: (u, _dt, _k, g) => {
        const up = u * 0.5;
        this.aim(
          this.gate(
            9.5 - up * 0.7,
            11.5 + up * 0.7 + jolt(u, 6) + jolt(u - 0.4, 6),
            12 + up,
          ),
          this.gate(14, 7.2, 55),
          54,
        );
        fly(u, 1.2, KITES_TITLE, 0);
        if (!g) return;
        rush(g, u, Math.exp(-u * 7) + (u > 0.4 ? Math.exp((0.4 - u) * 7) : 0));
        const big = (w: string, y: number, from: number, size: number) => {
          if (u < from) return;
          say(g, w, 745, y, {
            size,
            fill: from ? CREAM : GOLD,
            edge: INK,
            wide: 40,
            drop: INK,
            scale: 1 + 2.2 * Math.exp((from - u) * 16),
            turn: -0.03,
          });
        };
        big('FAST', 205, 0, 300);
        big('LAHORE', 450, 0.4, 228);
        const { own } = this;
        if (u > 0.8 && own) {
          const k = pop((u - 0.8) / 0.3);
          g.save();
          g.translate(mix(-500, 165, k), 440 + Math.sin(u * 3) * 5);
          g.rotate(-0.06);
          g.scale(0.86, 0.86);
          g.translate(-W / 2, -H / 2);
          g.drawImage(
            own.image,
            own.at[0],
            own.at[1],
            own.size[0],
            own.size[1],
          );
          g.restore();
        }
        if (u > 1.2) {
          const k = pop((u - 1.2) / 0.25);
          g.save();
          g.translate(790, 640);
          g.rotate(-0.03);
          g.scale(k, k);
          g.fillStyle = PINK;
          g.fillRect(-330, -42, 660, 84);
          g.restore();
          say(g, 'NOW FIND THE RIGHT ONE.', 790, 642, {
            size: 50,
            turn: -0.03,
            scale: k,
          });
        }
        if (u > 4)
          flood(g, `rgba(11,6,20,${clamp((u - 4) / 0.28).toFixed(3)})`);
      },
    };
  }

  /** 08:29:… in the corner. */
  private clockFace(g: Pen, t: number) {
    const c = clockAt(this.film, t),
      seconds = Math.floor(c),
      part = c % 1;
    g.save();
    g.translate(W - 214, 66);
    g.rotate(0.03);
    g.fillStyle = INK;
    g.fillRect(-176, -40, 352, 84);
    g.fillStyle = 60 - c < 9 ? PINK : GOLD;
    g.fillRect(-184, -48, 352, 84);
    g.restore();
    // Every digit in a place of its own: they are not equally wide, and they run.
    g.save();
    g.translate(W - 222, 62);
    g.rotate(0.03);
    let x = -152;
    const put = (n: number, size: number, wide: number, y: number) => {
      say(g, DIGITS[n]!, x + wide / 2, y, { size, fill: INK });
      x += wide;
    };
    const two = (n: number, size: number, wide: number, y: number) => {
      put(Math.floor(n / 10), size, wide, y);
      put(n % 10, size, wide, y);
    };
    two(8, 58, 35, 0);
    put(10, 58, 17, 0);
    two(29, 58, 35, 0);
    put(10, 58, 17, 0);
    two(seconds, 58, 35, 0);
    put(11, 36, 12, 7);
    two(Math.floor(part * 100), 36, 22, 7);
    g.restore();
  }

  // ---- the player's own figure for the title

  private portrait() {
    const { renderer, camera, scene } = this.ctx,
      world = scene.parent as THREE.Scene | null;
    if (!renderer || !world) return;
    this.hide();
    const cam = new THREE.PerspectiveCamera(32, W / H, 0.05, 100),
      p = this.on(20, 2.3),
      // The sun is in the east: he runs towards it, half to the camera.
      yaw = -Math.PI / 2 - 0.45 + 1.1;
    cam.layers.mask = camera.layers.mask;
    for (let t = 0; t < 1.23; t += 1 / 30) this.run(p, yaw, 6, 1 / 30, 0.12);
    cam.position.set(p[0] + 4.4, p[1] + 0.85, p[2] + 0.4);
    cam.lookAt(p[0], p[1] + 0.95, p[2]);
    cam.updateMatrixWorld();
    this.own = edged(
      photograph(
        renderer,
        world,
        cam,
        [this.hero.rig.group],
        Math.min(1.4, renderer.getPixelRatio() * 1.1),
        this.bright * 0.72,
      ),
      10,
    );
  }

  // ---- time

  /** One picture: shot `i` at `u` seconds. */
  private show(i: number, u: number, dt: number, g?: Pen) {
    const { film } = this,
      s = film.shots[i]!,
      next = film.shots[i + 1];
    const card = isCard(s.id);
    if (i !== this.shot) {
      const before = film.shots[this.shot];
      this.shot = i;
      for (const a of this.everyone) {
        a.look(undefined);
        a.rig.mouth = undefined;
      }
      // Behind a card the next shot was there already.
      if (!card && !(before && isCard(before.id))) this.settle(i);
      this.stand(card ? (next?.id ?? s.id) : s.id);
    }
    this.hide();
    // A card covers everything: the place of the next shot gets ready behind it.
    if (card && next) {
      this.draws[next.id](0, Math.min(dt, 1 / 30), 0, undefined);
    }
    this.speak(s, u);
    this.draws[s.id](u, dt, u / s.long, g);
    this.held.begin();
    for (const a of this.everyone)
      if (a.rig.group.visible) this.held.add(a.rig);
    this.held.end();
    const { renderer } = this.ctx,
      inside = card ? next?.inside : s.inside;
    if (renderer && this.bright)
      renderer.toneMappingExposure = this.bright * (inside ? 0.72 : 1);
  }
  private settle(i: number) {
    const id = this.film.shots[i]!.id;
    for (let n = 0; n < BEFORE; n += 1) this.draws[id](0, 0.09, 0, undefined);
  }
  /** The player stands near the camera: what the campus shows depends on it. */
  private stand(id: ShotId) {
    const at =
      id === 'ball'
        ? this.pitch
        : id === 'car'
          ? this.crossing
          : ['burst', 'stare', 'sir', 'oh'].includes(id)
            ? this.class
            : ['chai', 'cheer', 'pant', 'door'].includes(id)
              ? this.arm(8, 0)
              : this.on(id === 'leap' ? 3 : 14, 0);
    this.ctx.player.teleport([at[0], at[1] + 0.02, at[2]]);
  }
  /** The mouth goes with the voice. */
  private speak(s: Film['shots'][number], u: number) {
    if (!s.says || s.word === undefined) return;
    const who = s.id === 'sir' ? this.cast.sir : this.hero;
    who.rig.mouth = mouthOf(s.says, u - s.word);
  }

  /** Behind the roll call: everything is fetched, then every shot is drawn twice. */
  private prepare(dt: number) {
    const waited = performance.now() - this.began,
      picture = usePictureStore.getState().picture,
      face = !picture || faces.worn > 0 || waited > FACE_MS,
      all = this.things && this.everyone.every((a) => a.rig.ready);
    if (!(all && face) && waited < WAIT_MS) return;
    this.bright ||= this.ctx.renderer?.toneMappingExposure ?? 1;
    const { shots } = this.film,
      n = this.tried;
    this.tried += 1;
    if (n < shots.length * 3) {
      // Three pictures of each: its shaders are asked for, built, and used.
      const i = Math.floor(n / 3),
        s = shots[i]!;
      this.show(i, s.long * [0.02, 0.5, 0.95][n % 3]!, dt);
      return;
    }
    if (!this.own && n === shots.length * 3) {
      this.portrait();
      return;
    }
    if (!link.ready) {
      this.shot = -1;
      this.show(0, 0, dt);
      link.ready = true;
      return;
    }
    // The first shot stands ready.
    this.hide();
    this.draws.leap(0, 0, 0, undefined);
  }

  private close() {
    openingSeen();
    this.quit = true;
  }

  update(dt: number) {
    if (this.quit) return;
    const { clock, over } = link;
    if (link.startsAt === undefined || !clock) {
      this.prepare(dt);
      return;
    }
    const t = clock.now() - link.startsAt;
    if (t < 0) {
      this.prepare(dt);
      return;
    }
    const { film } = this;
    if (useOpeningStore.getState().stage !== 'film') {
      this.shot = -1;
      this.last = 0;
      useOpeningStore.setState({ stage: 'film' });
    }
    if (link.skip && this.leaving < 0) {
      this.leaving = 0;
      link.track?.stop(GONE);
    }
    // Pictures are left out, never played late: the figures go as far as the time went.
    const step = Math.min(0.1, Math.max(0, t - this.last));
    this.last = t;
    if (t >= film.seconds) {
      this.close();
      return;
    }
    const i = shotAt(film, t, Math.max(0, this.shot)),
      s = film.shots[i]!,
      u = t - film.starts[i]!,
      g = over?.g;
    if (g) clean(g, over.width, over.height);
    this.show(i, u, step, g);
    lookTo({ grey: s.id === 'oh' && u > 0.25 ? 1 : 0 }, 0);
    if (g && s.clock) this.clockFace(g, t);
    if (this.leaving < 0) return;
    this.leaving += dt;
    if (g) flood(g, `rgba(11,6,20,${clamp(this.leaving / GONE).toFixed(3)})`);
    if (this.leaving > GONE) this.close();
  }

  hud(): MiniGameHud {
    return { score: '', status: '', help: '' };
  }
  result() {
    return undefined;
  }
  /** Esc in the menu key's way (PlayerRig): nothing opens over a film. */
  escape(): boolean {
    link.skip = true;
    return true;
  }
  dispose() {
    this.gone = true;
    for (const back of this.undo.splice(0).reverse()) back();
    this.cuts.forEach(closeCut);
    freeTree(this.root);
  }
}

const isCard = (id: ShotId): boolean =>
  id === 'guard' ||
  id === 'mali' ||
  id === 'girls' ||
  id === 'danish' ||
  id === 'tipu';
/** The clock's: no text is made for every picture. */
const DIGITS = [...'0123456789:.'];
const KITES_OVER: readonly Vec3[] = [
    [5.9, 14.2, 16.5],
    [12.5, 15, 22],
    [14.5, 11.8, 27],
    [9.5, 16, 30],
  ],
  KITES_TITLE: readonly Vec3[] = [
    [3, 15.5, 26],
    [21, 15.6, 27],
    [18, 12.5, 34],
    [7, 17, 38],
  ];
/** Who sits on which chair. */
const SITTERS: readonly (readonly [Role, number])[] = [
  ['bilal', 0],
  ['zoya', 2],
  ['mina', 3],
  ['tipu', 1],
  ['omar', 5],
  ['danish', 6],
  ['hira', 8],
  ['sana', 9],
  ['ali', 11],
  ['saad', 10],
];

export const filmGame = {
  id: 'bombfblock' as const,
  title: 'Proxy!',
  modes: [{ id: PROXY, label: 'Watch' }],
  start: (ctx: MiniGameContext) => new Proxy(ctx),
};
