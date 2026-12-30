import * as THREE from 'three';
import { npcLook, NpcGeometryCache } from '../world/npc-meshes';
import { CharacterRig } from '../world/character-mesh';
import { CharacterAnimator, proportions } from '../systems/character';
import type { Interactable } from '../systems/interaction';
import { fxPlay, fxWant } from '../fx/sound';
import { extras } from '../state/extras-store';
import { physicsRef } from '../state/minigame-store';
import { FURNITURE_GROUPS } from '../systems/furniture-colliders';
import { CASES, CAT, clueById, ITEMS, STORY } from './data';
import { AT_IT, deal, farness, tickEvery } from './hunt';
import { Kitten } from './kitten';
import { buildClue, buildItem, buildLanterns, glintTexture } from './models';
import type { Thing } from './models';
import { MysteryPlay } from './play';
import { buildEmptyTable, TABLE } from './props';
import { mysterySamples } from './prepare';
import type { At } from './schema';
import { lookHeight, spotAt, spotOf } from './spots';
import type { Spot } from './places';
import { targetNow, today, useMysteryStore } from './store';

/**
 * Everything of the mystery that stands in the world: the place one looks for
 * now, small things to collect, people to ask, the cat and the last lanterns.
 * Things exist only while the player is near them; the sweep that decides so
 * runs twice a second, the rest per frame without new objects. What one does
 * with one's hands is in play.ts.
 */
type P3 = readonly [number, number, number];

/** Built inside the first, freed outside the second (m). */
const NEAR = 42,
  AWAY = 55;
const SWEEP_S = 0.5;
const GLINTS = 5,
  GLINT_REACH = 18;

interface Shown {
  thing: Thing;
  /** Takes its box out of the physics world again. */
  clear?: () => void;
  spot: Spot;
}
interface Person {
  rig: CharacterRig;
  animator: CharacterAnimator;
  yaw: number;
  spot: Spot;
}
/** Something that shines; a hidden thing also ticks. */
interface Shine {
  at: P3;
  up: number;
  ticks: boolean;
}

const near = (p: P3, x: number, y: number, z: number, r: number) =>
  Math.abs(p[1] - y) < 12 && Math.hypot(p[0] - x, p[2] - z) < r;

const TABLES = CASES.flatMap((c) => c.facts).filter((f) => f.show);

/** A table one cannot walk through. */
function solidTable(spot: Spot): (() => void) | undefined {
  const physics = physicsRef.current;
  if (!physics) return undefined;
  const { R, world } = physics;
  const box = world.createCollider(
    R.ColliderDesc.cuboid(TABLE.wide / 2, TABLE.high / 2, TABLE.deep / 2)
      .setTranslation(
        spot.position[0],
        spot.floor + TABLE.high / 2,
        spot.position[2],
      )
      .setRotation({
        x: 0,
        y: Math.sin(spot.yaw / 2),
        z: 0,
        w: Math.cos(spot.yaw / 2),
      })
      .setCollisionGroups(FURNITURE_GROUPS),
  );
  // Another body has another physics world; the old one is gone with its boxes.
  return () => {
    if (physicsRef.current?.world === world) world.removeCollider(box, true);
  };
}

export class MysteryWorld {
  readonly group = new THREE.Group();
  readonly play: MysteryPlay;
  private readonly things = new Map<string, Shown>();
  private readonly people = new Map<string, Person>();
  private readonly looks = new NpcGeometryCache();
  private readonly kitten: Kitten;
  /** The one that sits behind the player in the end. */
  private readonly spy: Kitten;
  /** Holds the shaders of all things for as long as the mystery lasts. */
  private readonly samples = mysterySamples();
  /** Nothing is put into the world before the shaders are there. */
  private open = false;
  private readonly glintMap = glintTexture();
  private readonly glints: THREE.Sprite[] = [];
  /** What may shine now, nearest first. */
  private readonly shining: Shine[] = [];
  private lanterns: ReturnType<typeof buildLanterns> | undefined;
  private lanternsAt = 0;
  private lanternX = 0;
  private lanternZ = 0;
  private sky = 0;
  private sweepIn = 0;
  /** Something was built in this sweep. */
  private built = false;
  /** Places still to be worked out: one per frame, so that nothing is felt. */
  private readonly unknown: At[] = [
    ...ITEMS.map((i) => i.at),
    deal(CAT.places, 1, today(), 'cat').cards[0]!.at,
    ...STORY.helpers.map((h) => h.at),
  ];
  private tickIn = 0;
  private hands = false;
  private raised = false;
  /** Where the player is now: E during a scene is always nearest. */
  private readonly feet: [number, number, number] = [0, 0, 0];
  private seconds = 0;

  constructor(
    private readonly still: boolean,
    /** Has the shaders of an object built in the background. */
    warm: (o: THREE.Object3D) => Promise<unknown>,
  ) {
    this.kitten = new Kitten(this.group, warm);
    this.spy = new Kitten(this.group, warm);
    this.group.name = 'mystery';
    for (let i = 0; i < GLINTS; i += 1) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.glintMap,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          fog: false,
          opacity: 0,
        }),
      );
      sprite.visible = false;
      sprite.name = 'mystery-glint';
      this.glints.push(sprite);
      this.group.add(sprite);
    }
    this.play = new MysteryPlay(
      this.group,
      this.spy,
      still,
      this.glintMap,
      warm,
    );
    this.sky = useMysteryStore.getState().sky;
    this.group.add(this.samples);
    void warm(this.group)
      .catch(() => undefined) // then each is built when it is first seen
      .then(() => (this.open = true));
  }

  // ---- twice a second: what is there ----

  private keep(id: string, at: At, build: () => Thing, seen: Set<string>) {
    seen.add(id);
    if (this.things.has(id)) return;
    // One thing in each picture; the others follow in the next ones.
    if (this.built) {
      this.sweepIn = 0;
      return;
    }
    this.built = true;
    const spot = spotAt(at),
      thing = build();
    thing.group.position.set(...spot.position);
    // The models look along +z, places face -z.
    thing.group.rotation.y = spot.yaw + Math.PI;
    this.group.add(thing.group);
    this.things.set(id, { thing, spot });
  }

  private person(
    id: string,
    who: {
      name: string;
      body: 'male' | 'female';
      role?: string | undefined;
      at: At;
    },
    seen: Set<string>,
  ) {
    seen.add(id);
    if (this.people.has(id)) return;
    const spot = spotAt(who.at);
    const { body, look, key } = npcLook({
      id: `mystery:${who.name}`,
      archetype:
        who.role === 'shopkeeper' || who.role === 'librarian'
          ? who.role
          : 'student',
      body: who.body,
      spawn: spot.position,
      spawnAt: 0,
      activities: [],
    });
    const rig = new CharacterRig(body, look, this.looks.get(body, look, key));
    rig.group.name = `mystery-person-${id}`;
    rig.group.position.set(spot.position[0], spot.floor, spot.position[2]);
    rig.group.rotation.y = spot.yaw;
    this.group.add(rig.group);
    this.people.set(id, {
      rig,
      animator: new CharacterAnimator(proportions(body)),
      yaw: spot.yaw,
      spot,
    });
  }

  private sweep(x: number, y: number, z: number) {
    if (!this.open) return;
    this.built = false;
    const s = useMysteryStore.getState();
    const targets: Interactable[] = [];
    const things = new Set<string>(),
      people = new Set<string>();
    this.shining.length = 0;
    const inReach = (id: string, at: At) =>
      near(
        spotAt(at).position,
        x,
        y,
        z,
        this.things.has(id) || this.people.has(id) ? AWAY : NEAR,
      );
    const offer = (
      id: string,
      spot: Spot,
      height: number,
      verb: string,
      label: string,
      act: () => void,
    ) =>
      targets.push({
        id,
        type: 'actor',
        position: [spot.position[0], spot.floor, spot.position[2]],
        height,
        verb,
        label,
        use: act,
      });
    const shine = (spot: Spot, up: number, ticks = false) =>
      this.shining.push({ at: spot.position, up, ticks });

    // The place the hunt looks for now; its glow belongs to play.ts.
    const target = targetNow(s.hunt);
    if (target && !this.play.scene) {
      const spot = spotOf(target.id);
      const there = near(spot.position, x, y, z, NEAR);
      this.play.show(there ? target.id : undefined);
      if (there && farness([x, y, z], spot.position) < AT_IT + 0.6)
        offer(
          `clue:${target.id}`,
          spot,
          clueById.get(target.id)?.cover === 'chair' ? 0.6 : lookHeight(spot),
          'Search',
          target.box ? 'Under all this' : 'Something is under it',
          () => this.play.search(),
        );
      for (const h of STORY.helpers) {
        if (!inReach(`helper:${h.id}`, h.at)) continue;
        this.person(`helper:${h.id}`, h, people);
        offer(`helper:${h.id}`, spotAt(h.at), 1.5, 'Ask', h.name, () =>
          s.show({ kind: 'helper', id: h.id }),
        );
      }
    } else if (!target && !this.play.scene) this.play.show(undefined);
    // Small things that wait for somebody who looks.
    for (const item of ITEMS) {
      if (s.items.includes(item.id) || this.play.holds(item.id)) continue;
      const id = `item:${item.id}`;
      if (!inReach(id, item.at)) continue;
      const spot = spotAt(item.at);
      this.keep(id, item.at, () => buildItem(item.id), things);
      offer(
        id,
        spot,
        lookHeight(spot),
        'Pick up',
        'Something small glitters',
        () => {
          this.play.take(item.id, spot);
          this.sweepIn = 0;
        },
      );
      shine(spot, 0.14, true);
    }
    // Tables that belong to a case stand there always, for everybody to see.
    for (const f of TABLES) {
      const id = `table:${f.id}`;
      if (!inReach(id, f.at)) continue;
      this.keep(id, f.at, buildEmptyTable, things);
      const shown = this.things.get(id);
      if (shown) shown.clear ??= solidTable(shown.spot);
    }
    // The open case.
    const c = CASES.find((k) => k.id === s.caseId);
    if (c && !s.cases[c.id]?.done) {
      for (const f of c.facts) {
        const id = `fact:${f.id}`;
        if (!inReach(id, f.at)) continue;
        const spot = spotAt(f.at);
        if (!f.show) this.keep(id, f.at, () => buildClue('note'), things);
        offer(id, spot, lookHeight(spot), 'Look', f.title, () =>
          s.show({ kind: 'fact', id: f.id }),
        );
        if (!s.cases[c.id]?.notes.includes(f.id)) shine(spot, 0.1);
      }
      for (const p of c.suspects) {
        if (!inReach(`suspect:${p.id}`, p.at)) continue;
        this.person(`suspect:${p.id}`, p, people);
        offer(`suspect:${p.id}`, spotAt(p.at), 1.5, 'Question', p.name, () =>
          s.show({ kind: 'suspect', id: p.id }),
        );
      }
    }
    // The cat of the day.
    const place = deal(CAT.places, 1, today(), 'cat').cards[0]!;
    const catSpot = spotAt(place.at);
    this.kitten.place(
      near(catSpot.position, x, y, z, NEAR) ? place : undefined,
      catSpot,
    );
    if (this.kitten.ready)
      offer(
        'mystery:cat',
        catSpot,
        lookHeight(catSpot),
        'Pat',
        CAT.name,
        () => {
          this.kitten.pat();
          useMysteryStore.getState().meetCat(place.id);
          s.show({ kind: 'cat' });
        },
      );

    for (const [id, t] of this.things)
      if (!things.has(id)) {
        t.clear?.();
        t.thing.dispose();
        this.things.delete(id);
      }
    for (const [id, p] of this.people)
      if (!people.has(id)) {
        // Whoever stands there stays until one has got up again.
        if (this.play.scene && id.startsWith('helper:')) continue;
        this.group.remove(p.rig.group);
        p.rig.dispose();
        this.people.delete(id);
      }
    // With both hands full E belongs to them, not to the campus. The words of
    // the prompt would also lie on the photo before the eyes.
    const { scene, raised } = this.play;
    const clue = raised && targets.find((t) => t.id.startsWith('clue:'));
    extras.targets =
      scene || raised
        ? [
            {
              id: 'mystery:hands',
              type: 'actor',
              position: this.feet,
              height: 1.5,
              verb: '',
              label: '',
              use: scene ? this.play.tap : clue ? clue.use! : this.play.lower,
            },
          ]
        : targets;
    const d = (at: P3) => Math.hypot(at[0] - x, at[2] - z);
    this.shining.sort((a, b) => d(a.at) - d(b.at));
  }

  // ---- every frame ----

  /** `busy`: a menu is open. The scene in the hands waits for it. */
  update(
    dt: number,
    busy: boolean,
    camera: THREE.PerspectiveCamera,
    gl: THREE.WebGLRenderer,
    all: THREE.Scene,
  ) {
    const player = physicsRef.current?.player;
    if (!player) return;
    this.seconds += dt;
    const [x, y, z] = player.feet();
    this.feet[0] = x;
    this.feet[1] = y;
    this.feet[2] = z;
    const next = this.unknown.pop();
    if (next) {
      spotAt(next);
      return;
    }
    this.sweepIn -= dt;
    if (
      this.sweepIn <= 0 ||
      this.hands !== this.play.scene ||
      this.raised !== this.play.raised
    ) {
      this.hands = this.play.scene;
      this.raised = this.play.raised;
      this.sweepIn = SWEEP_S;
      this.sweep(x, y, z);
    }
    if (this.open) this.play.update(dt, busy, camera, gl, all);
    this.shineAll(dt, x, y, z, busy || this.play.scene);
    for (const p of this.people.values()) {
      // They turn to somebody who comes close.
      const { position } = p.rig.group,
        dx = x - position.x,
        dz = z - position.z,
        want = Math.hypot(dx, dz) < 3.2 ? Math.atan2(-dx, -dz) : p.yaw,
        turn = want - p.rig.group.rotation.y;
      p.rig.group.rotation.y +=
        Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 3.5);
      p.rig.applyPose(
        p.animator.update({
          distance: 0,
          dt: Math.min(dt, 0.1),
          grounded: true,
        }),
      );
    }
    this.kitten.update(dt, this.seconds, x, y, z);
    this.updateLanterns(dt, x, y, z);
  }

  /** A mini-game runs: the mystery waits. */
  rest() {
    this.play.rest();
  }

  private shineAll(dt: number, x: number, y: number, z: number, busy: boolean) {
    let ticks: Shine | undefined;
    for (let i = 0; i < GLINTS; i += 1) {
      const sprite = this.glints[i]!,
        spot = this.shining[i];
      const far = spot ? Math.hypot(spot.at[0] - x, spot.at[2] - z) : Infinity;
      if (spot?.ticks && !ticks) ticks = spot;
      sprite.visible = far < GLINT_REACH;
      if (!spot || !sprite.visible) continue;
      sprite.position.set(spot.at[0], spot.at[1] + spot.up, spot.at[2]);
      const beat = this.still
        ? 0.45
        : Math.max(0, Math.sin(this.seconds * 1.9 + i * 2.1)) ** 5;
      const strong = 1 - (far / GLINT_REACH) * 0.55;
      sprite.material.opacity = beat * strong * 0.9;
      sprite.material.rotation = this.still ? 0 : this.seconds * 0.25;
      sprite.scale.setScalar(0.22 + beat * 0.3 + far * 0.012);
    }
    // Near a hidden thing it ticks, faster and faster. A heart beats already
    // when one looks for a piece of the photo.
    const s = useMysteryStore.getState();
    const every =
      ticks && !busy && !s.hunt
        ? tickEvery(farness([x, y, z], ticks.at))
        : undefined;
    if (every === undefined) return;
    this.tickIn = Math.min(this.tickIn, every) - dt;
    if (this.tickIn > 0) return;
    this.tickIn = every;
    fxWant('mystery');
    fxPlay('fx-mystery-tick', { at: ticks!.at });
  }

  // ---- the last evening ----

  private updateLanterns(dt: number, x: number, y: number, z: number) {
    const { sky } = useMysteryStore.getState();
    if (sky !== this.sky) {
      this.sky = sky;
      this.lanterns?.dispose();
      this.lanterns = buildLanterns(this.still ? 60 : 140);
      this.lanternsAt = 0;
      this.lanterns.rise(0, x, y, z);
      this.group.add(this.lanterns.group);
      this.lanternX = x;
      this.lanternZ = z;
    }
    if (!this.lanterns) return;
    this.lanternsAt += dt * (this.still ? 0.5 : 1);
    this.lanterns.rise(this.lanternsAt, this.lanternX, 0, this.lanternZ);
    if (this.lanternsAt > 95) {
      this.lanterns.dispose();
      this.lanterns = undefined;
    }
  }

  /** A photo of the cat, taken from where the player stands. */
  photo(gl: THREE.WebGLRenderer, scene: THREE.Scene): string | undefined {
    const player = physicsRef.current?.player;
    return player && this.kitten.photo(gl, scene, player.feet());
  }

  dispose() {
    extras.targets = [];
    this.play.dispose();
    this.things.forEach((t) => {
      t.clear?.();
      t.thing.dispose();
    });
    this.things.clear();
    this.people.forEach((p) => p.rig.dispose());
    this.people.clear();
    this.looks.dispose();
    this.kitten.dispose();
    this.spy.dispose();
    this.lanterns?.dispose();
    this.samples.traverse((o) => {
      if (o instanceof THREE.Mesh) (o.material as THREE.Material).dispose();
    });
    this.glints.forEach((g) => g.material.dispose());
    this.glintMap.dispose();
    this.group.removeFromParent();
  }
}
