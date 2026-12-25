import * as THREE from 'three';
import { npcLook, NpcGeometryCache } from '../world/npc-meshes';
import { CharacterRig } from '../world/character-mesh';
import { CharacterAnimator, proportions } from '../systems/character';
import type { Interactable } from '../systems/interaction';
import { extras } from '../state/extras-store';
import { physicsRef } from '../state/minigame-store';
import { boxById, CASES, CAT, clueById, ITEMS, STORY } from './data';
import { buzzEvery, deal, farness, Lap, warmth } from './hunt';
import { Kitten } from './kitten';
import {
  buildAnswer,
  buildBox,
  buildClue,
  buildItem,
  buildLanterns,
  glintTexture,
} from './models';
import type { Thing } from './models';
import { mysterySamples } from './prepare';
import type { At, Clue } from './schema';
import { chime } from './sounds';
import { lookHeight, spotAt, spotOf } from './spots';
import type { Spot } from './places';
import { targetNow, today, useMysteryStore, whenNow } from './store';

/**
 * Everything of the mystery that stands in the world: the thing one looks for
 * now, small things to collect, people to ask, the cat and the last lanterns.
 * Things exist only while the player is near them; the sweep that decides so
 * runs twice a second, the rest per frame without new objects.
 */
type P3 = readonly [number, number, number];

/** Built inside the first, freed outside the second (m). */
const NEAR = 42,
  AWAY = 55;
const SWEEP_S = 0.5;
const GLINTS = 3,
  GLINT_REACH = 15;
/** How long one looks up or stands still (s), and how far from the spot (m). */
const LOOK_S = 1.8,
  STILL_S = 4,
  ON_IT = 1.15,
  LOOK_UP = 0.62;
/** Height of a ceiling when nothing solid is above (m). */
const CEILING = 3.1;

interface Shown {
  thing: Thing;
  spot: Spot;
}
interface Person {
  rig: CharacterRig;
  animator: CharacterAnimator;
  yaw: number;
  spot: Spot;
}

const near = (p: P3, x: number, y: number, z: number, r: number) =>
  Math.abs(p[1] - y) < 12 && Math.hypot(p[0] - x, p[2] - z) < r;

export class MysteryWorld {
  readonly group = new THREE.Group();
  private readonly things = new Map<string, Shown>();
  private readonly people = new Map<string, Person>();
  private readonly looks = new NpcGeometryCache();
  private readonly kitten: Kitten;
  /** Holds the shaders of all things for as long as the mystery lasts. */
  private readonly samples = mysterySamples();
  /** Nothing is put into the world before the shaders are there. */
  private open = false;
  private readonly glintMap = glintTexture();
  private readonly glints: THREE.Sprite[] = [];
  /** What may shine now, nearest first. */
  private readonly shining: { at: P3; up: number }[] = [];
  private answer: Shown | undefined;
  private lanterns: ReturnType<typeof buildLanterns> | undefined;
  private lanternsAt = 0;
  private sky = 0;
  private readonly lap = new Lap();
  private sweepIn = 0;
  /** Places still to be worked out: one per frame, so that nothing is felt. */
  private readonly unknown: At[] = [
    ...ITEMS.map((i) => i.at),
    deal(CAT.places, 1, today(), 'cat').cards[0]!.at,
    ...STORY.helpers.map((h) => h.at),
  ];
  private buzzIn = 0;
  private ringIn = 3;
  private wasAt = '';
  private standX = 0;
  private standZ = 0;
  private seconds = 0;
  private readonly still: boolean;

  constructor(
    still: boolean,
    /** Has the shaders of an object built in the background. */
    warm: (o: THREE.Object3D) => Promise<unknown>,
  ) {
    this.still = still;
    this.kitten = new Kitten(this.group, warm);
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
    const shine = (spot: Spot, up: number) =>
      this.shining.push({ at: spot.position, up });

    // The thing the hunt looks for now.
    const target = targetNow(s.hunt);
    if (target) {
      const spot = spotOf(target.id);
      const id = `clue:${target.id}`;
      if (near(spot.position, x, y, z, this.things.has(id) ? AWAY : NEAR)) {
        if (target.box) {
          const inside =
            target.hunt.id === 'story'
              ? 'key'
              : target.hunt.id === 'final'
                ? 'letter'
                : 'medal';
          this.keep(
            id,
            boxById.get(target.id)!.at,
            () => buildBox(inside),
            things,
          );
          offer(id, spot, lookHeight(spot), 'Open', 'A brass box', () =>
            s.show({ kind: 'box' }),
          );
          shine(spot, 0.2);
        } else {
          const clue = clueById.get(target.id)!;
          this.keep(
            id,
            clue.at,
            () => buildClue(clue.show, spot.position[1] - spot.floor > 0.4),
            things,
          );
          this.offerClue(clue, id, spot, s.knocks, offer);
          shine(spot, clue.show === 'chair' ? 0.8 : 0.1);
        }
      }
      for (const h of STORY.helpers) {
        if (!inReach(`helper:${h.id}`, h.at)) continue;
        this.person(`helper:${h.id}`, h, people);
        offer(`helper:${h.id}`, spotAt(h.at), 1.5, 'Ask', h.name, () =>
          s.show({ kind: 'helper', id: h.id }),
        );
      }
    }
    // Small things, some only at night, in rain or in fog.
    for (const item of ITEMS) {
      if (s.items.includes(item.id)) continue;
      const id = `item:${item.id}`;
      if (!inReach(id, item.at) || !whenNow(item.when)) continue;
      const spot = spotAt(item.at);
      this.keep(id, item.at, () => buildItem(item.id), things);
      offer(id, spot, lookHeight(spot), 'Pick up', item.name, () =>
        s.find(item.id),
      );
      shine(spot, 0.14);
    }
    // The open case.
    const c = CASES.find((k) => k.id === s.caseId);
    if (c && !s.cases[c.id]?.done) {
      for (const f of c.facts) {
        const id = `fact:${f.id}`;
        if (!inReach(id, f.at)) continue;
        const spot = spotAt(f.at);
        this.keep(id, f.at, () => buildClue('note'), things);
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
        t.thing.dispose();
        this.things.delete(id);
      }
    for (const [id, p] of this.people)
      if (!people.has(id)) {
        this.group.remove(p.rig.group);
        p.rig.dispose();
        this.people.delete(id);
      }
    extras.targets = targets;
    const d = (at: P3) => Math.hypot(at[0] - x, at[2] - z);
    this.shining.sort((a, b) => d(a.at) - d(b.at));
  }

  /** What E does at a clue. Looking up, standing and walking need no key. */
  private offerClue(
    clue: Clue,
    id: string,
    spot: Spot,
    knocks: number,
    offer: (
      id: string,
      spot: Spot,
      height: number,
      verb: string,
      label: string,
      act: () => void,
    ) => void,
  ) {
    const s = useMysteryStore.getState();
    const height = clue.show === 'chair' ? 0.6 : lookHeight(spot);
    if (clue.do === 'take')
      offer(id, spot, height, 'Take', 'Something is here', s.solve);
    else if (clue.do === 'knock')
      offer(
        `${id}:${knocks}`,
        spot,
        height,
        knocks ? 'Knock again' : 'Knock',
        ['Somebody at home?', 'Hm…', 'That sounds hollow'][knocks] ?? '',
        () => {
          s.knock();
          this.sweepIn = 0;
        },
      );
    else if (clue.do === 'count')
      offer(id, spot, height, 'Read', 'A question', () =>
        s.show({ kind: 'count' }),
      );
  }

  // ---- every frame ----

  update(dt: number, busy: boolean) {
    const player = physicsRef.current?.player;
    if (!player) return;
    this.seconds += dt;
    const feet = player.feet(),
      [x, y, z] = feet;
    const next = this.unknown.pop();
    if (next) {
      spotAt(next);
      return;
    }
    this.sweepIn -= dt;
    if (this.sweepIn <= 0) {
      this.sweepIn = SWEEP_S;
      this.sweep(x, y, z);
    }
    if (!busy) this.hunt(dt, feet, player.pitch());
    this.shineAll(dt, x, z, busy);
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

  private hunt(dt: number, feet: P3, pitch: number) {
    const s = useMysteryStore.getState();
    const target = targetNow(s.hunt);
    if (!target) {
      this.clearAnswer();
      return;
    }
    const spot = spotOf(target.id);
    const key = `${target.hunt.id}:${s.hunt!.step}`;
    if (key !== this.wasAt) {
      this.wasAt = key;
      this.lap.reset();
      this.clearAnswer();
      this.buzzIn = 0;
      this.sweepIn = 0;
    }
    // Hot and cold.
    const far = farness(feet, spot.position),
      warm = warmth(far);
    if (warm !== s.warm) useMysteryStore.setState({ warm });
    const every = buzzEvery(warm);
    this.buzzIn = every === undefined ? 0.4 : Math.min(this.buzzIn, every) - dt;
    if (every !== undefined && this.buzzIn <= 0) {
      this.buzzIn = every;
      chime('buzz');
      useMysteryStore.setState({ buzzes: s.buzzes + 1 });
    }
    if (target.box) return;
    // The things one does with the body.
    const clue = clueById.get(target.id)!;
    const dx = feet[0] - spot.position[0],
      dz = feet[2] - spot.position[2],
      level = Math.abs(feet[1] - spot.floor) < 1.2,
      there = level && Math.hypot(dx, dz) < ON_IT;
    let share = s.share;
    if (clue.do === 'look') {
      const looking = there && pitch > LOOK_UP;
      share = Math.max(0, Math.min(1, share + (looking ? dt : -dt) / LOOK_S));
      this.showAnswer(
        there,
        share,
        feet,
        target.hunt.steps[s.hunt!.step]!.digit,
      );
    } else if (clue.do === 'still') {
      const moved = Math.hypot(feet[0] - this.standX, feet[2] - this.standZ);
      this.standX = feet[0];
      this.standZ = feet[2];
      share = there && moved < 0.004 ? Math.min(1, share + dt / STILL_S) : 0;
    } else if (clue.do === 'circle')
      share = level ? this.lap.move(dx, dz, clue.radius!) : 0;
    else return;
    if (share >= 1) {
      this.lap.reset();
      this.clearAnswer();
      s.solve();
    } else if (
      Math.round(share * 50) !== Math.round(s.share * 50) ||
      share === 0
    ) {
      if (share !== s.share) useMysteryStore.setState({ share });
    } else if (clue.do !== 'circle') useMysteryStore.setState({ share });
  }

  /** The drawn star on the ceiling comes out while one looks at it. */
  private showAnswer(there: boolean, share: number, feet: P3, digit: number) {
    if (!there && share <= 0) {
      this.clearAnswer();
      return;
    }
    if (!this.answer) {
      const spot = spotAt(
        clueById.get(targetNow(useMysteryStore.getState().hunt)!.id)!.at,
      );
      const { R, world } = physicsRef.current!;
      const hit = world.castRay(
        new R.Ray(
          { x: spot.position[0], y: feet[1] + 2, z: spot.position[2] },
          { x: 0, y: 1, z: 0 },
        ),
        24,
        true,
      );
      const height = hit ? hit.timeOfImpact + 2 : CEILING;
      const thing = buildAnswer(digit);
      thing.group.position.set(
        spot.position[0],
        feet[1] + height - 0.06,
        spot.position[2],
      );
      thing.group.rotation.y = playerYaw();
      thing.group.scale.setScalar(Math.max(1, height * 0.36));
      this.group.add(thing.group);
      this.answer = { thing, spot };
    }
    const star = this.answer.thing.parts.star as THREE.Mesh;
    (star.material as THREE.MeshBasicMaterial).opacity = 0.14 + share * 0.86;
  }

  private clearAnswer() {
    this.answer?.thing.dispose();
    this.answer = undefined;
  }

  private shineAll(dt: number, x: number, z: number, busy: boolean) {
    let first = Infinity;
    for (let i = 0; i < GLINTS; i += 1) {
      const sprite = this.glints[i]!,
        spot = this.shining[i];
      const far = spot ? Math.hypot(spot.at[0] - x, spot.at[2] - z) : Infinity;
      if (i === 0) first = far;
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
    this.ringIn -= dt;
    if (!busy && first < 7 && this.ringIn <= 0) {
      this.ringIn = 4.5;
      chime('glint', this.shining[0]!.at as [number, number, number]);
    }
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
  private lanternX = 0;
  private lanternZ = 0;

  /** A photo of the cat, taken from where the player stands. */
  photo(gl: THREE.WebGLRenderer, scene: THREE.Scene): string | undefined {
    const player = physicsRef.current?.player;
    return player && this.kitten.photo(gl, scene, player.feet());
  }

  dispose() {
    extras.targets = [];
    this.clearAnswer();
    this.things.forEach((t) => t.thing.dispose());
    this.things.clear();
    this.people.forEach((p) => p.rig.dispose());
    this.people.clear();
    this.looks.dispose();
    this.kitten.dispose();
    this.lanterns?.dispose();
    this.samples.traverse((o) => {
      if (o instanceof THREE.Mesh) (o.material as THREE.Material).dispose();
    });
    this.glints.forEach((g) => g.material.dispose());
    this.glintMap.dispose();
    this.group.removeFromParent();
  }
}

const playerYaw = () => physicsRef.current?.player.yaw() ?? 0;
