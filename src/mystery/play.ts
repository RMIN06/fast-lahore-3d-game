import * as THREE from 'three';
import { shake, fx, heartbeat, lookTo, mayScare } from '../fx/screen';
import { fxPlay, fxWant } from '../fx/sound';
import { useCameraStore } from '../state/camera-store';
import { gameInput, physicsRef } from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import { useTaskStore } from '../state/task-store';
import { buildCover, SEARCH_S } from './covers';
import type { CoverThing, HandGoal, HandSound } from './covers';
import { boxById, clueById, itemById } from './data';
import { framed } from './frame';
import { Hands } from './hands';
import {
  AT_IT,
  beatsFor,
  clearness,
  farness,
  nearness,
  PIECES,
  SHARP,
} from './hunt';
import type { Hunt } from './hunt';
import type { Kitten } from './kitten';
import { buildBox, buildItem, LIES_FLAT, WHEELS, wheelTurn } from './models';
import type { Thing } from './models';
import { selfPortrait } from './photo';
import type { Spot } from './places';
import { buildRoll, buildSamosa, buildToyCamera, PaperSwarm } from './props';
import { chime } from './sounds';
import { spotOf } from './spots';
import { huntById, isOwed, targetNow, useMysteryStore } from './store';
import {
  loadPicture,
  PIECE_H,
  PIECE_W,
  placeInWhole,
  TornPhoto,
} from './torn-photo';

/**
 * The torn photo and the hidden things as one plays them: the paper in the
 * hand, kneeling down and searching, the tape, the lock and what jumps out of
 * the box. It runs after the player's own camera of the same picture, so it may
 * move the camera; the player stands still meanwhile.
 *
 * Places in the hand are metres in front of the eyes. They are drawn at three
 * fifths of the size and the distance, which looks the same and never sticks in
 * a wall that one stands at.
 */
const NEAR_EYES = 0.6;
type Phase =
  | 'none'
  | 'take'
  | 'walk'
  | 'kneel'
  | 'search'
  | 'rise'
  | 'found'
  | 'tape'
  | 'lock'
  | 'surprise'
  | 'up'
  | 'gift';
type Surprise = 'you' | 'samosa' | 'butterflies' | 'letter';

interface Pose {
  at: THREE.Vector3;
  turn: THREE.Quaternion;
  size: number;
}
const pose = (): Pose => ({
  at: new THREE.Vector3(),
  turn: new THREE.Quaternion(),
  size: 1,
});
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => {
  const k = clamp(x);
  return k * k * (3 - 2 * k);
};
const v = new THREE.Vector3(),
  v2 = new THREE.Vector3(),
  q = new THREE.Quaternion(),
  q2 = new THREE.Quaternion(),
  e = new THREE.Euler(),
  m = new THREE.Matrix4(),
  back = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
const DEEP = -0.75;
/** The eye is above the lock: a number is read a little higher (teeth). */
const SEEN_FROM_ABOVE = 0.35;
/** Seconds of play before an old reward for the hidden things is given. */
const OWED_AFTER = 6;

export class MysteryPlay {
  /** Hangs on the camera. */
  private readonly rig = new THREE.Group();
  private readonly paper = new THREE.Group();
  private readonly tapes: THREE.Mesh[] = [];
  private readonly tapePaint = new THREE.MeshStandardMaterial({
    color: '#f0dfa6',
    transparent: true,
    opacity: 0.5,
    roughness: 0.18,
    depthWrite: false,
  });
  private readonly tapeShape = new THREE.PlaneGeometry(1, 1).translate(
    0.5,
    0,
    0,
  );
  private readonly halo: THREE.Sprite;
  private readonly sparks: THREE.Sprite[] = [];
  private hands: Hands | undefined;
  private handSize = NEAR_EYES;
  private photo: TornPhoto | undefined;
  private photoOf = '';
  private readonly now = Array.from({ length: PIECES }, pose);
  private readonly goal = Array.from({ length: PIECES }, pose);
  private phase: Phase = 'none';
  private t = 0;
  private before = 0;
  private hunt: Hunt | undefined;
  private level = 0;
  /** Rises when the picture gets clearer: the hand lifts it by itself (s). */
  private lifted = 9;

  // The place.
  private placeId = '';
  private spot: Spot | undefined;
  private cover: CoverThing | undefined;
  private box: Thing | undefined;
  private roll: Thing | undefined;
  private p = 0;
  private letGo = 0;
  private yaw0 = 0;
  /** From the place to the player, flat. */
  private readonly away = new THREE.Vector3(0, 0, 1);
  private readonly hold: [number, number, number] = [0, 0, 0];
  private readonly stand = new THREE.Matrix4();

  // The camera.
  private readonly eye = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();
  private readonly eyeGoal = new THREE.Vector3();
  private readonly aimGoal = new THREE.Vector3();
  private quick = 6;
  private weight = 0;
  private fov = 60;
  private fov0 = 0;

  // In the box.
  private surprise: Surprise = 'letter';
  private readonly wheels = [0, 0, 0, 0];
  private readonly toothAt = [0, 0, 0, 0];
  private polaroid: THREE.Mesh | undefined;
  private polaroidMap: THREE.Texture | undefined;
  private samosa: Thing | undefined;
  private swarm: PaperSwarm | undefined;
  private toy: Thing | undefined;

  // A hidden thing.
  private gift: Thing | undefined;
  private giftHolder: THREE.Group | undefined;
  private giftId = '';
  private readonly giftFrom = new THREE.Vector3();
  private leaving = 0;

  /** Third person before the hunt: the player gets it back. */
  private third = false;
  /** Asked once for each visit, so never right after WASTED. */
  private owed = isOwed();
  private played = 0;
  private beating = false;
  private walked = 0;
  private lastX = 0;
  private lastZ = 0;

  constructor(
    private readonly world: THREE.Group,
    private readonly kitten: Kitten,
    private readonly still: boolean,
    glint: THREE.Texture,
    private readonly warm: (o: THREE.Object3D) => Promise<unknown>,
  ) {
    this.rig.name = 'mystery-rig';
    this.rig.visible = false;
    this.paper.scale.setScalar(NEAR_EYES);
    this.rig.add(this.paper);
    world.add(this.rig);
    const light = () => {
      const s = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glint,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          fog: false,
          opacity: 0,
        }),
      );
      s.visible = false;
      return s;
    };
    this.halo = light();
    this.halo.name = 'mystery-halo';
    world.add(this.halo);
    for (let i = 0; i < 9; i += 1) {
      const s = light();
      this.sparks.push(s);
      this.paper.add(s);
    }
    for (let i = 0; i < 3; i += 1) {
      const strip = new THREE.Mesh(this.tapeShape, this.tapePaint);
      strip.visible = false;
      strip.renderOrder = 2;
      this.tapes.push(strip);
      this.paper.add(strip);
    }
  }

  /** The player looks at something and does not walk. */
  get scene(): boolean {
    return (
      this.phase !== 'none' && this.phase !== 'walk' && this.phase !== 'take'
    );
  }
  /** The photo is before the eyes, by itself or because the player wants it. */
  raised = false;
  /** E with the photo before the eyes: down with it. */
  readonly lower = () => {
    if (this.phase === 'take') {
      if (this.t < 1.3) return;
      useMysteryStore.getState().hush();
      this.go('walk');
    }
    this.lifted = 9;
    if (useMysteryStore.getState().up) useMysteryStore.setState({ up: false });
  };
  /** A press of E during a scene, also one that is shorter than a picture. */
  readonly tap = () => {
    if (this.phase === 'gift' && this.t > 1) this.tapped = true;
  };
  private tapped = false;
  /** The thing of this name is in the hand already. */
  holds(item: string): boolean {
    return this.giftId === item;
  }

  // ---- what the world tells ----

  /** Puts the cover (and the box) at the place, or takes them away. */
  show(id: string | undefined) {
    if (id === this.placeId) return;
    if (id && this.scene) return;
    this.clearPlace();
    if (!id) return;
    this.placeId = id;
    const spot = (this.spot = spotOf(id));
    const place = clueById.get(id) ?? boxById.get(id)!;
    const isBox = boxById.has(id);
    this.cover = buildCover(place.cover, isBox);
    this.yaw0 = spot.yaw + Math.PI;
    this.cover.group.position.set(...spot.position);
    this.cover.group.rotation.y = this.yaw0;
    this.world.add(this.cover.group);
    if (isBox) {
      const hunt = targetNow(useMysteryStore.getState().hunt)?.hunt;
      this.surprise = surpriseOf(hunt);
      this.box = buildBox(
        hunt?.id === 'story'
          ? 'key'
          : hunt?.id === 'final'
            ? 'letter'
            : 'medal',
      );
      this.box.group.position.set(...spot.position);
      this.box.group.rotation.y = this.yaw0;
      this.world.add(this.box.group);
      for (let i = 0; i < WHEELS; i += 1) {
        this.wheels[i] = wheelTurn(-SEEN_FROM_ABOVE);
        this.box.parts[`wheel${i}`]!.rotation.x = this.wheels[i]!;
      }
    }
    // As it lies there: nothing is moved yet.
    this.cover.move(0, 0, this.armed().goal, () => undefined);
  }

  /** E at the place. */
  search() {
    const player = physicsRef.current?.player;
    if (!player || !this.spot || !this.cover || this.scene) return;
    const feet = player.feet();
    this.freeze(feet);
    const { position } = this.spot;
    this.away.set(feet[0] - position[0], 0, feet[2] - position[2]);
    if (this.away.lengthSq() < 0.01)
      this.away.set(Math.sin(player.yaw()), 0, Math.cos(player.yaw()));
    this.away.normalize();
    this.yaw0 = this.cover.group.rotation.y;
    this.letGo = 0;
    this.go('kneel');
    useMysteryStore.setState({
      doing: 'search',
      up: false,
      caption: undefined,
    });
    fxPlay('fx-mystery-pocket');
  }

  /** E at a hidden thing. */
  take(id: string, spot: Spot) {
    const player = physicsRef.current?.player;
    if (!player || this.scene) return;
    this.freeze(player.feet());
    this.gift = buildItem(id);
    this.giftHolder = framed(this.gift, LIES_FLAT.has(id));
    this.giftHolder.userData.size = this.giftHolder.scale.x;
    this.paper.add(this.giftHolder);
    this.giftId = id;
    this.giftFrom.set(...spot.position);
    this.giftFrom.y += 0.1;
    this.leaving = 0;
    this.tapped = false;
    this.armed();
    this.go('gift');
    useMysteryStore.setState({ doing: 'watch', up: false });
    fxPlay('fx-mystery-lift');
  }

  // ---- every frame, after the player's camera ----

  update(
    dt: number,
    busy: boolean,
    camera: THREE.PerspectiveCamera,
    gl: THREE.WebGLRenderer,
    all: THREE.Scene,
  ) {
    const player = physicsRef.current?.player;
    if (!player) return;
    const s = useMysteryStore.getState();
    this.follow(s.hunt && huntById(s.hunt.id));
    const feet = player.feet();
    if (this.scene) {
      if (!s.hunt && this.phase !== 'gift') this.stop();
      else player.teleport(this.hold);
    }
    const step = busy ? 0 : dt;
    this.before = this.t;
    this.t += step;
    if (!this.hunt && this.phase === 'none') this.back();
    this.played += step;
    if (this.owed && this.played > OWED_AFTER) {
      this.owed = false;
      if (isOwed()) s.reap();
    }
    if (this.fov0 === 0 && this.weight === 0) this.fov0 = camera.fov;
    this.heart(feet, busy);
    if (!busy) {
      this.walked += Math.min(
        0.4,
        Math.hypot(feet[0] - this.lastX, feet[2] - this.lastZ),
      );
      this.lastX = feet[0];
      this.lastZ = feet[2];
    }
    this.act(step, gl, all);
    this.see(step, camera);
    // The rig hangs on the camera as it is now.
    this.rig.position.copy(camera.position);
    this.rig.quaternion.copy(camera.quaternion);
    this.rig.updateMatrixWorld(true);
    this.draw(step);
    const mode = usePlayerStore.getState().mode;
    this.rig.visible =
      this.phase !== 'none' &&
      !useCameraStore.getState().up &&
      (this.scene || mode === 'first' || (mode === 'third' && s.up));
  }

  /** A mini-game runs, or the mystery is off: nothing of it is seen or heard. */
  rest() {
    if (this.scene) this.stop();
    this.raised = false;
    this.rig.visible = false;
    this.halo.visible = false;
    if (this.beating) heartbeat(0);
    this.beating = false;
  }

  private freeze(feet: readonly number[]) {
    for (let i = 0; i < 3; i += 1) this.hold[i] = feet[i]!;
    const { seated, setSeated } = useTaskStore.getState();
    if (seated) setSeated(undefined);
  }

  private go(phase: Phase) {
    this.phase = phase;
    this.t = this.before = 0;
  }
  private once(at: number): boolean {
    return this.before < at && this.t >= at;
  }
  private armed(): Hands {
    if (!this.hands) {
      this.hands = new Hands(this.warm);
      this.rig.add(this.hands.group);
      fxWant('mystery');
    }
    return this.hands;
  }

  /** A hunt began, went on or was left. */
  private follow(hunt: Hunt | undefined) {
    if (hunt?.id === this.hunt?.id) {
      const step = useMysteryStore.getState().hunt?.step ?? 0;
      // "Start again" in the middle of the same hunt.
      if (hunt && step === 0 && this.photoOf === `${hunt.id}:late`)
        this.begin(hunt);
      else if (hunt && step > 0) this.photoOf = `${hunt.id}:late`;
      return;
    }
    if (!hunt) {
      if (this.phase !== 'gift') this.stop();
      this.hunt = undefined;
      this.photo?.dispose();
      this.photo = undefined;
      if (this.phase === 'walk' || this.phase === 'take') this.go('none');
      return;
    }
    this.begin(hunt);
  }

  private begin(hunt: Hunt) {
    this.stop();
    this.hunt = hunt;
    this.photo?.dispose();
    const { hunt: progress } = useMysteryStore.getState();
    const step = progress?.step ?? 0;
    this.photoOf = step ? `${hunt.id}:late` : hunt.id;
    this.photo = new TornPhoto(
      hunt.steps.map((x) => x.clue),
      hunt.box,
      hunt.steps.map((x) => x.digit),
    );
    for (const piece of this.photo.pieces) this.paper.add(piece);
    this.armed();
    this.level = progress ? clearness(progress) : 0;
    this.photo.clear(PIECES, step === PIECES ? this.level : 0, false);
    for (let i = 0; i <= Math.min(step, 3); i += 1)
      this.photo.clear(i, i < step ? SHARP : this.level, false);
    if (step < 3) void loadPicture(hunt.steps[step + 1]!.clue);
    this.now.forEach((n) => {
      n.at.set(-0.1, 0.55, -1);
      n.size = 1;
    });
    if (usePlayerStore.getState().mode === 'third') {
      this.third = true;
      usePlayerStore.getState().setMode('first');
    }
    this.go('take');
  }
  /** The hunt is over: the view is the one from before. */
  private back() {
    if (this.third && usePlayerStore.getState().mode === 'first')
      usePlayerStore.getState().setMode('third');
    this.third = false;
  }

  /** Ends whatever scene runs; the camera is the player's again. */
  private stop() {
    if (this.scene) this.go(this.hunt ? 'walk' : 'none');
    this.weight = 0;
    this.giftId = '';
    this.gift?.dispose();
    this.giftHolder?.removeFromParent();
    this.gift = this.giftHolder = undefined;
    this.clearPlace();
    this.sparks.forEach((x) => (x.visible = false));
    if (this.beating) heartbeat(0);
    this.beating = false;
    useMysteryStore.setState({ doing: 'walk', share: 0 });
  }

  private clearPlace() {
    this.placeId = '';
    this.spot = undefined;
    this.p = 0;
    this.cover?.dispose();
    this.box?.dispose();
    this.roll?.dispose();
    this.samosa?.dispose();
    this.swarm?.dispose();
    this.toy?.dispose();
    this.cover = this.box = this.roll = this.samosa = this.toy = undefined;
    this.swarm = undefined;
    if (this.polaroid) {
      this.polaroid.removeFromParent();
      this.polaroid.geometry.dispose();
      (this.polaroid.material as THREE.Material).dispose();
      this.polaroidMap?.dispose();
      this.polaroid = undefined;
    }
    this.kitten.place(undefined, undefined);
    this.halo.visible = false;
  }

  // ---- hot and cold ----

  private heart(feet: readonly [number, number, number], busy: boolean) {
    const s = useMysteryStore.getState();
    const target = targetNow(s.hunt);
    const walking = this.phase === 'walk' || this.phase === 'take';
    let near = 0,
      here = false;
    if (target && walking && !busy) {
      const far = farness(feet, spotOf(target.id).position);
      near = nearness(far);
      here = far < AT_IT;
    }
    const tenth = Math.round(near * 10) / 10;
    if (!busy && (tenth !== s.near || here !== s.here))
      useMysteryStore.setState({ near: tenth, here });
    const bpm = beatsFor(near);
    if (bpm) {
      const soft = mayScare() ? 1 : 0.35;
      heartbeat(bpm, (0.16 + 0.6 * near) * soft);
      this.beating = true;
    } else if (this.beating) {
      heartbeat(0);
      this.beating = false;
    }
    this.photo?.glow(
      walking
        ? near * near * (this.still ? 0.6 : 0.35 + 0.65 * fx.heart.pulse)
        : 0,
    );
    // The place itself glows with the same heart.
    const shows =
      this.spot && (walking || this.phase === 'kneel') && near + this.p < 2;
    this.halo.visible =
      Boolean(shows) || this.phase === 'lock' || this.phase === 'surprise';
    if (shows && this.spot) {
      const k = walking ? near : 1 - this.t;
      this.halo.position.set(...this.spot.position);
      this.halo.position.y += (this.cover?.eye.y ?? 0) > 1 ? 0.55 : 0.16;
      this.halo.scale.setScalar(0.7 + 0.9 * k);
      this.halo.material.opacity =
        Math.max(0, k) ** 2 * (this.still ? 0.55 : 0.3 + 0.55 * fx.heart.pulse);
    }
  }

  // ---- what happens ----

  private act(dt: number, gl: THREE.WebGLRenderer, all: THREE.Scene) {
    const s = useMysteryStore.getState();
    switch (this.phase) {
      case 'none':
        return;
      case 'take':
      case 'walk':
        this.inHand(dt);
        return;
      case 'kneel':
        this.closeUp();
        this.cover!.group.rotation.y = turnTo(
          this.yaw0,
          Math.atan2(this.away.x, this.away.z),
          smooth(this.t / 0.6),
        );
        if (this.box) this.box.group.rotation.y = this.cover!.group.rotation.y;
        this.layDown();
        if (this.once(0.3)) this.toHands(1);
        if (this.t > 0.3) this.sweep(0);
        if (this.t > 0.75) this.go('search');
        return;
      case 'search': {
        const held = gameInput.isHeld('interact');
        const { forward, right } = gameInput.axes();
        this.letGo = held ? 0 : this.letGo + dt;
        this.closeUp();
        if (held) this.p = Math.min(1, this.p + dt / SEARCH_S);
        this.sweep(dt);
        this.layDown();
        const share = Math.round(this.p * 50) / 50;
        if (share !== s.share) useMysteryStore.setState({ share });
        if (this.p >= 1) {
          useMysteryStore.setState({ doing: 'watch', share: 0 });
          this.go(s.hunt!.step >= PIECES ? 'lock' : 'found');
        } else if (this.letGo > 0.35 && (forward !== 0 || right !== 0))
          this.go('rise');
        return;
      }
      case 'rise':
        // One walks on; what was moved stays moved.
        this.weight = Math.min(this.weight, 1 - smooth(this.t / 0.45));
        this.sweep(dt);
        this.layDown();
        if (this.t > 0.45) {
          this.toHands(NEAR_EYES);
          useMysteryStore.setState({ doing: 'walk' });
          this.go('walk');
        }
        return;
      case 'found':
        this.found(dt);
        return;
      case 'tape':
        this.tape(dt);
        return;
      case 'lock':
        this.lock(dt);
        return;
      case 'surprise':
        this.surprised(dt, gl, all);
        return;
      case 'up':
        this.weight = 1 - smooth(this.t / 0.7);
        this.kitten.update(
          dt,
          this.t,
          this.hold[0],
          this.hold[1],
          this.hold[2],
        );
        this.swarm?.update(dt);
        if (this.t > 0.7) {
          this.clearPlace();
          this.go('walk');
          s.finish();
        }
        return;
      case 'gift':
        this.show3d(dt);
        return;
    }
  }

  /** Walking: the paper in the right hand, or held up to the eyes. */
  private inHand(dt: number) {
    const { hunt, up, say } = useMysteryStore.getState();
    this.raised = false;
    if (!hunt || !this.photo || !this.hunt) return;
    const { step } = hunt;
    if (this.phase === 'take') {
      if (this.once(0.02)) {
        this.toHands(NEAR_EYES);
        fxPlay('fx-mystery-flutter');
      }
      if (this.once(1.25)) {
        fxPlay('fx-mystery-catch');
        say(
          step === 0
            ? 'A torn piece of a photo'
            : step < PIECES
              ? `You have ${step + 1} of the 4 pieces`
              : 'The photo is complete',
          step === 0
            ? 'Where is this? The next piece is hidden there.'
            : step < PIECES
              ? 'Find the place on the front one.'
              : 'The brass box is at the place on the back.',
        );
      }
      if (this.t > 4.2) {
        useMysteryStore.getState().hush();
        this.go('walk');
      }
    }
    const level = clearness(hunt);
    if (level > this.level) {
      this.lifted = 0;
      fxPlay('fx-mystery-develop');
    }
    if (level !== this.level) {
      this.level = level;
      this.photo.clear(Math.min(step, PIECES), level, true);
    }
    this.lifted += dt;
    this.raised = up || this.phase === 'take' || this.lifted < 2.4;
    this.carry(step, this.raised, dt);
    if (this.phase === 'take') this.fallIn(step);
  }

  /** Goals of the four pieces and both hands while they are carried. */
  private carry(step: number, raised: boolean, dt: number) {
    const whole = step >= PIECES;
    const bob = this.still ? 0 : Math.sin(this.walked * 4.2) * 0.006;
    const swing = this.still ? 0 : Math.cos(this.walked * 2.1) * 0.005;
    if (raised) v.set(swing * 0.4, -0.045 + bob * 0.4, whole ? -0.5 : -0.42);
    else v.set(0.27 + swing, (whole ? -0.2 : -0.205) + bob, -0.46);
    e.set(raised ? -0.08 : -0.36, raised ? 0 : -0.3, raised ? 0 : 0.03);
    q.setFromEuler(e);
    const size = raised ? (whole ? 0.82 : 1.3) : whole ? 0.62 : 0.95;
    this.fan(step, v, q, size);
    const { goal } = this.armed();
    const w = PIECE_W * size * (whole ? 1 : 0.5),
      low = PIECE_H * size * (whole ? 0.62 : 0.4);
    for (const s of [0, 1] as const) {
      const hand = goal[s];
      if (s || raised) {
        v2.set((s ? 1 : -1) * (w + GRIP.out), -low - GRIP.down, GRIP.near)
          .applyQuaternion(q)
          .add(v);
        hand.at.copy(v2);
        hold(hand);
      } else {
        hand.at.set(-0.34, DEEP, -0.2);
        hand.curl = 0.3;
      }
    }
    this.ease(dt, 9);
  }

  /** The current piece in front, the older ones like cards behind it. */
  private fan(
    step: number,
    at: THREE.Vector3,
    turn: THREE.Quaternion,
    size: number,
  ) {
    const whole = step >= PIECES;
    for (let i = 0; i < PIECES; i += 1) {
      const g = this.goal[i]!;
      g.size = size;
      if (whole) {
        // Seen from its back.
        placeInWhole(i, g.at).multiplyScalar(size);
        g.at.x = -g.at.x;
        g.at.applyQuaternion(turn).add(at);
        g.turn.copy(turn).multiply(q2.setFromAxisAngle(UP, Math.PI));
        continue;
      }
      const k = step - i;
      if (k < 0) continue;
      g.at
        .set(-0.02 * k, 0.017 * k, -0.007 * k)
        .applyQuaternion(turn)
        .add(at);
      g.turn
        .copy(turn)
        .multiply(q2.setFromAxisAngle(v2.set(0, 0, 1), 0.13 * k));
    }
  }

  private ease(dt: number, quick: number) {
    const k = 1 - Math.exp(-dt * quick);
    for (let i = 0; i < PIECES; i += 1) {
      const n = this.now[i]!,
        g = this.goal[i]!;
      n.at.lerp(g.at, k);
      n.turn.slerp(g.turn, k);
      n.size += (g.size - n.size) * k;
    }
  }

  /** The first moment: paper that comes down like a leaf and is caught. */
  private fallIn(step: number) {
    const k = clamp(this.t / 1.25);
    if (k >= 1) return;
    const { goal } = this.armed();
    for (const s of [0, 1] as const)
      if (k < 0.72) goal[s].at.y -= 0.5 * (1 - k / 0.72);
    for (let i = 0; i <= Math.min(step, 3); i += 1) {
      const n = this.now[i]!,
        g = this.goal[i]!;
      const fall = 1 - k;
      n.at.copy(g.at);
      n.at.x += Math.sin(k * 11 + i) * 0.3 * fall;
      n.at.y += 0.62 * fall * fall + 0.05 * Math.sin(k * 14) * fall;
      n.at.z -= 0.55 * fall;
      e.set(
        Math.sin(k * 9 + i) * 1.1 * fall,
        k * 9.42 - 9.42,
        Math.cos(k * 8) * 0.8 * fall,
      );
      n.turn.copy(g.turn).multiply(q2.setFromEuler(e));
      n.size = g.size;
    }
  }

  // ---- at the place ----

  private toHands(size: number) {
    this.handSize = size;
    if (size !== 1) this.armed().elbows();
    const { goal } = this.armed();
    goal[0].at.set(-0.32, DEEP, -0.25);
    goal[1].at.set(0.32, DEEP, -0.25);
    this.armed().update(0, Infinity);
  }

  /** Eye over the place, from the side where the player stands. */
  private closeUp() {
    const { spot, cover, away } = this;
    if (!spot || !cover) return;
    const right = v.set(away.z, 0, -away.x);
    const { eye } = cover;
    this.eyeGoal
      .set(...spot.position)
      .addScaledVector(away, eye.z)
      .addScaledVector(right, eye.x + cover.along * this.p);
    this.eyeGoal.y += eye.y;
    this.aimGoal
      .set(...spot.position)
      .addScaledVector(right, cover.along * 0.8 * this.p)
      .addScaledVector(away, eye.y > 1 ? 0.2 : 0.03);
    this.aimGoal.y += eye.y > 1 ? 0.45 : this.box ? 0.1 : 0.02;
    this.armed().elbows(cover.elbow);
    this.fov = eye.y > 1 ? 68 : 58;
    this.quick = 6;
    if (this.phase === 'kneel') this.weight = smooth(this.t / 0.7);
  }

  private readonly sound = (s: HandSound) =>
    void fxPlay(`fx-mystery-${s}`, { at: this.spot!.position, vital: true });

  /** Hands follow the cover; both are in the world, 1:1. */
  private sweep(dt: number) {
    const hands = this.armed();
    this.cover!.move(this.p, dt, hands.goal, this.sound);
    // Where nobody pushes, the hands wait over the heap.
    this.cover!.group.updateMatrixWorld(true);
    back.copy(this.view);
    for (const h of hands.goal)
      h.at.applyMatrix4(this.cover!.group.matrixWorld).applyMatrix4(back);
    this.carryAway(dt);
  }

  /** The pieces one has are in the pocket meanwhile. */
  private carryAway(dt: number) {
    const { hunt } = useMysteryStore.getState();
    const step = hunt?.step ?? 0;
    for (let i = 0; i < PIECES; i += 1) {
      if (step < PIECES && i > step) continue;
      this.goal[i]!.at.set(0.34, DEEP, -0.4);
    }
    this.ease(dt, 9);
  }

  /** What is hidden lies under the cover: the next piece, the tape or the box. */
  private layDown() {
    const step = useMysteryStore.getState().hunt?.step ?? 0;
    if (step >= PIECES || !this.spot) return;
    if (step === 3) {
      if (!this.roll) {
        this.roll = buildRoll();
        this.world.add(this.roll.group);
      }
      this.roll.group.position.set(...this.spot.position);
      this.roll.group.position.y += 0.016;
      this.roll.group.rotation.set(-Math.PI / 2, 0, 0);
      this.roll.group.scale.setScalar(1.3);
      return;
    }
    this.lying(this.now[step + 1]!);
  }

  /** The paper on the floor, told in places of the hand. */
  private lying(n: Pose) {
    v.set(...this.spot!.position);
    v.y += 0.012;
    q.setFromAxisAngle(UP, Math.atan2(this.away.x, this.away.z) + 0.2);
    q.multiply(q2.setFromAxisAngle(v2.set(1, 0, 0), -Math.PI / 2));
    this.toEyes(n, v, q, 1);
  }

  /** A place in the world as a place in the hand. */
  private toEyes(
    n: Pose,
    at: THREE.Vector3,
    turn: THREE.Quaternion,
    size: number,
  ) {
    n.at.copy(at).applyMatrix4(this.view).divideScalar(NEAR_EYES);
    n.turn.setFromRotationMatrix(m.extractRotation(this.view)).multiply(turn);
    n.size = size / NEAR_EYES;
  }

  private readonly from = pose();
  /** The next piece shines, flies up, turns and is caught. */
  private found(dt: number) {
    const s = useMysteryStore.getState();
    const FLY = 0.55,
      CATCH = 1.85;
    const next = this.next;
    if (this.once(0.0001)) {
      this.next = s.hunt!.step + 1;
      fxPlay('fx-mystery-glitter', { at: this.spot!.position });
      return;
    }
    if (this.t < FLY) this.sweep(dt);
    else this.cover!.move(1, dt, this.spare.goal, () => undefined);
    if (next <= 3)
      this.sparkle(
        this.now[next]!.at,
        clamp(this.t / 0.4) * (1 - clamp((this.t - CATCH) / 0.6)),
        0.5,
      );
    if (this.t < FLY) {
      this.layDown();
      const { goal } = this.armed();
      for (const x of [0, 1] as const) goal[x].at.y -= this.t * 0.7;
      return;
    }
    if (this.once(FLY)) {
      s.solve();
      if (next > 3) {
        this.toHands(NEAR_EYES);
        this.face();
        this.go('tape');
        return;
      }
      copyPose(this.from, this.now[next]!);
      this.level = 0;
      this.photo!.clear(next - 1, SHARP, false);
      this.photo!.clear(next, 0, false);
      if (next < 3) void loadPicture(this.hunt!.steps[next + 1]!.clue);
      fxPlay('fx-mystery-flutter');
    }
    if (this.once(FLY + 0.25)) this.toHands(NEAR_EYES);
    if (this.t > FLY + 0.25) {
      this.carry(next, true, dt);
      const { goal } = this.armed();
      const come = clamp((this.t - FLY - 0.25) / (CATCH - FLY - 0.25));
      for (const x of [0, 1] as const) goal[x].at.y -= 0.35 * (1 - come);
    } else this.fanGoal(next);
    // Down there to up here, with two turns on the way.
    const k = clamp((this.t - FLY) / (CATCH - FLY)),
      n = this.now[next]!,
      g = this.goal[next]!;
    if (k < 1) {
      const way = smooth(k);
      n.at.lerpVectors(this.from.at, g.at, way);
      n.at.y += Math.sin(Math.PI * k) * 0.16;
      n.size = this.from.size + (g.size - this.from.size) * way;
      n.turn.copy(this.from.turn).slerp(g.turn, way);
      e.set(
        Math.sin(k * Math.PI * 2) * 0.5,
        (1 - (1 - k) ** 2) * Math.PI * 4,
        0,
      );
      n.turn.multiply(q2.setFromEuler(e));
    }
    if (this.once(CATCH)) {
      fxPlay('fx-mystery-catch', { vital: true });
      chime('found');
      const letter = this.hunt!.steps[next - 1]!.letter;
      s.say(`Piece ${next + 1} of 4`, letter ?? LINES[next - 1]);
    }
    if (this.t > 1.1) this.weight = 1 - smooth((this.t - 1.1) / 0.8);
    if (this.once(1.05)) this.face();
    if (this.t > 2.6) {
      this.lifted = -4;
      this.clearPlace();
      useMysteryStore.setState({ doing: 'walk' });
      this.go('walk');
    }
  }
  private next = 0;

  /** Goal of the flying piece before the hands are there. */
  private fanGoal(step: number) {
    v.set(0, -0.045, -0.42);
    e.set(-0.08, 0, 0);
    this.fan(step, v, q.setFromEuler(e), 1.3);
  }

  /** The player looks at the place when the close-up is over. */
  private face() {
    physicsRef.current?.player.setYaw(Math.atan2(this.away.x, this.away.z));
  }

  // ---- the tape ----

  private tape(dt: number) {
    const s = useMysteryStore.getState();
    const { goal } = this.armed();
    const SIZE = 0.86,
      JOIN = 0.95,
      EACH = 0.36,
      RIP = [2.75, 3.5, 4.2] as const,
      TURN = 5.05,
      END = 8.2;
    this.weight = 1 - smooth(this.t / 0.9);
    const middle = v.set(0, -0.015, -0.52);
    const over = smooth((this.t - TURN) / 0.8);
    const lift = Math.sin(Math.PI * over) * 0.04;
    q.setFromAxisAngle(UP, over * Math.PI);
    for (let i = 0; i < PIECES; i += 1) {
      const n = this.now[i]!,
        g = this.goal[i]!;
      placeInWhole(i, g.at).multiplyScalar(SIZE);
      const at = JOIN + i * EACH,
        k = clamp((this.t - at) / 0.42);
      // First each floats for itself around the middle.
      const loose = 1 - smooth(k);
      g.at.multiplyScalar(1 + 0.75 * loose);
      g.at.x += Math.sin(this.t * 1.7 + i * 2) * 0.012 * loose;
      g.at.y += Math.cos(this.t * 1.3 + i) * 0.014 * loose;
      g.at.z = 0.05 * loose * Math.sin(i * 3 + 1);
      e.set(
        0.35 * loose * Math.sin(i * 5 + this.t),
        (k > 0 ? (1 - k) * Math.PI * 2 : 0) * (i % 2 ? -1 : 1) +
          0.25 * loose * Math.sin(this.t + i),
        0.3 * loose * Math.cos(i * 4),
      );
      g.turn.copy(q).multiply(q2.setFromEuler(e));
      g.at.applyQuaternion(q).add(middle);
      g.at.y += lift;
      g.size = SIZE;
      if (this.t < 0.8) continue;
      copyPose(n, g);
      if (this.once(at + 0.42)) {
        fxPlay('fx-mystery-press', { vital: true, rate: 0.92 + 0.05 * i });
        shake(0.007, 0.14, 24);
      }
    }
    if (this.t < 0.8) this.ease(dt, 7);
    if (this.once(0.02)) {
      fxPlay('fx-mystery-flutter');
      for (const j of [0, 1, 2]) this.photo!.clear(j, SHARP, false);
      this.photo!.clear(3, SHARP, false);
      this.level = 0;
      this.photo!.clear(PIECES, 0, false);
    }
    // The tape: down the middle, across, and one over the corner.
    const roll = this.roll?.group;
    if (roll && roll.parent !== this.paper) {
      this.world.remove(roll);
      this.paper.add(roll);
      roll.position.set(0.1, -0.35, -0.9);
    }
    let tip = 0,
      busy = false;
    for (let i = 0; i < 3; i += 1) {
      if (this.once(RIP[i]!)) fxPlay('fx-mystery-tape', { vital: true });
      const k = clamp((this.t - RIP[i]!) / 0.5);
      this.strip(i, k, SIZE, middle, q);
      if (this.once(RIP[i]! + 0.52)) {
        fxPlay('fx-mystery-press');
        shake(0.004, 0.1, 24);
      }
      if (this.t > RIP[i]! - 0.25 && this.t < RIP[i]! + 0.55) {
        tip = i;
        busy = true;
      }
    }
    if (roll) {
      const strip = this.tapes[tip]!;
      if (busy) {
        const k = clamp((this.t - RIP[tip as 0 | 1 | 2]) / 0.5);
        v2.set(STRIPS[tip]!.long * SIZE * k, 0, 0.04)
          .applyQuaternion(strip.quaternion)
          .add(strip.position);
      } else
        v2.set(
          this.t < RIP[0] ? 0.25 : 0.42,
          this.t < RIP[0] ? 0.16 : -0.5,
          -0.5,
        );
      roll.position.lerp(v2, 1 - Math.exp(-dt * (busy ? 22 : 6)));
      roll.scale.setScalar(1);
      roll.rotation.set(Math.PI / 2, this.t * (busy ? 9 : 1), 0.3);
      if (this.t > TURN) roll.visible = false;
    }
    if (this.once(TURN)) {
      fxPlay('fx-mystery-flutter');
      this.photo!.clear(PIECES, 1, true);
      this.level = 1;
    }
    if (this.once(TURN + 0.85)) {
      fxPlay('fx-mystery-catch', { vital: true });
      chime('found');
      s.say(
        this.hunt!.steps[3]!.letter
          ? 'The last piece, and old tape'
          : 'All four pieces',
        this.hunt!.steps[3]!.letter ??
          'The back is one picture. The brass box is there.',
      );
    }
    // Both hands keep the paper at its sides, and let go while it turns.
    const grip = smooth((this.t - 0.5) / 0.5),
      free = Math.sin(Math.PI * clamp((this.t - TURN + 0.15) / 1.1));
    for (const x of [0, 1] as const) {
      const out = x ? 1 : -1,
        hand = goal[x];
      hand.at.set(
        out * (PIECE_W * SIZE + GRIP.out + 0.13 * free),
        middle.y - 0.08 - 0.5 * (1 - grip) - 0.05 * free,
        middle.z + GRIP.near,
      );
      hold(hand);
      if (!x || !busy) continue;
      // The right hand draws the tape.
      v2.copy(this.roll!.group.position);
      hand.at.lerp(v2.setZ(v2.z + 0.09).setY(v2.y - 0.05), 0.9);
      hand.curl = 0.6;
      hand.twist = 0.2;
      hand.wrist = 0.2;
    }
    if (this.t > END) {
      this.clearPlace();
      this.lifted = 0;
      useMysteryStore.setState({ doing: 'walk' });
      this.go('walk');
    }
  }

  /** Strip `i` of the tape, `k` of it stuck down, on the front of the photo. */
  private strip(
    i: number,
    k: number,
    size: number,
    middle: THREE.Vector3,
    turn: THREE.Quaternion,
  ) {
    const strip = this.tapes[i]!,
      { from, long, way } = STRIPS[i]!;
    strip.visible = k > 0.01;
    if (!strip.visible) return;
    strip.position
      .set(from[0] * size, from[1] * size, 0.0035)
      .applyQuaternion(turn)
      .add(middle);
    strip.quaternion
      .copy(turn)
      .multiply(q2.setFromAxisAngle(v2.set(0, 0, 1), way));
    strip.scale.set(long * size * k, 0.026 * size, 1);
  }

  // ---- the box ----

  /** A point of the box in the world. */
  private atBox(x: number, y: number, z: number, out: THREE.Vector3) {
    return out.set(x, y, z).applyMatrix4(this.stand);
  }

  private lock(dt: number) {
    const box = this.box!,
      hands = this.armed();
    box.group.updateMatrixWorld(true);
    this.stand.copy(box.group.matrixWorld);
    this.sweepAside(dt);
    hands.elbows();
    const FIRST = 0.7,
      EACH = 0.62,
      BOLT = FIRST + EACH * 4 + 0.15,
      LID = BOLT + 0.45,
      END = LID + 2.4;
    const open = smooth((this.t - LID) / 1.3);
    this.quick = 5;
    this.fov = 46;
    this.weight = 1;
    this.atBox(0.02, 0.24 + 0.3 * open, 0.5 + 0.2 * open, this.eyeGoal);
    this.atBox(0, 0.07 + 0.07 * open, 0.08 - 0.08 * open, this.aimGoal);
    if (this.once(0.05)) {
      // The cat has to be fetched; it sits behind the player before one turns round.
      if (this.surprise === 'you') this.catBehind();
      this.hands!.update(0, 9);
    }
    const digits = this.hunt!.steps.map((x) => x.digit);
    let at = -1;
    for (let i = 0; i < WHEELS; i += 1) {
      const from = FIRST + i * EACH,
        k = clamp((this.t - from) / 0.48);
      if (this.t > from - 0.15 && this.t < from + 0.5) at = i;
      // Always at least half a turn, so that one sees it run.
      const way = digits[i]! < 4 ? digits[i]! + 10 : digits[i]!;
      const turned = way * (1 - (1 - k) ** 1.6);
      const tooth = Math.floor(turned + 0.02);
      if (tooth !== this.toothAt[i]) {
        this.toothAt[i] = tooth;
        fxPlay('fx-mystery-tooth', {
          at: this.spot!.position,
          gain: k >= 1 ? 1.8 : 1,
          vital: true,
        });
      }
      // It falls into the tooth instead of gliding.
      const soft = tooth + smooth((turned - tooth) * 1.6 - 0.3);
      box.parts[`wheel${i}`]!.rotation.x = wheelTurn(
        (k >= 1 ? way : soft) - SEEN_FROM_ABOVE,
      );
    }
    if (this.once(BOLT)) {
      fxPlay('fx-mystery-bolt', { at: this.spot!.position, vital: true });
      shake(0.012, 0.2, 26);
    }
    if (this.once(LID))
      fxPlay('fx-mystery-lid', { at: this.spot!.position, vital: true });
    box.parts.lid!.rotation.x = -open * 1.95;
    // Gold comes out of the box.
    this.atBox(0, 0.1 + 0.08 * open, 0.02, this.halo.position);
    this.halo.scale.setScalar(0.4 + 1.1 * open);
    this.halo.material.opacity = 0.5 * open;
    this.halo.material.rotation = this.still ? 0 : this.t * 0.2;
    const rise = smooth((this.t - LID - 0.9) / 1.3);
    this.treasure(this.surprise === 'samosa' ? 0 : rise);
    // The right forefinger turns the wheels, then both hands lift the lid.
    back.copy(this.view);
    const lifting = smooth((this.t - BOLT - 0.1) / 0.35),
      done = smooth((this.t - LID - 0.8) / 0.5);
    for (const x of [0, 1] as const) {
      const hand = hands.goal[x],
        out = x ? 1 : -1;
      if (lifting > 0) {
        const a = -open * 1.95;
        v.set(
          out * 0.15,
          0.15 + Math.cos(a) * 0.03 - Math.sin(a) * 0.29,
          -0.14 + Math.cos(a) * 0.29 + Math.sin(a) * 0.03,
        );
        hand.curl = 0.4;
        hand.twist = 0.9;
        hand.wrist = 0.2;
        v.y -= done * 0.3;
        v.z += done * 0.3;
      } else if (x) {
        const wheel = at < 0 ? 1.5 : at;
        const spin = at < 0 ? 0 : Math.sin(this.t * 34) * 0.008;
        v.set((wheel - 1.5) * 0.054 + 0.035, 0.045 + spin, 0.235);
        hand.curl = 0.42;
        hand.twist = 0.9;
        hand.wrist = -0.1;
      } else {
        v.set(-0.24, 0.08, 0.12);
        hand.curl = 0.3;
        hand.twist = 0.5;
        hand.wrist = 0.1;
      }
      hand.at.copy(v).applyMatrix4(this.stand).applyMatrix4(back);
    }
    if (this.t > END) this.go('surprise');
  }

  /** Leaves that still fly come to rest. */
  private sweepAside(dt: number) {
    const { goal } = this.spare;
    this.cover?.move(1, dt, goal, () => undefined);
    if (
      this.cover &&
      this.t > 0.5 &&
      this.box &&
      this.cover.group.position.y === this.spot!.position[1] &&
      this.surprise
    ) {
      // Dust on the lid is gone when the lid moves.
      this.cover.group.children.forEach((c) => {
        if (c instanceof THREE.Mesh && !(c instanceof THREE.InstancedMesh))
          c.visible = false;
      });
    }
    this.carryAway(dt);
  }
  private readonly spare = {
    goal: [
      { at: new THREE.Vector3(), curl: 0, twist: 0, wrist: 0 },
      { at: new THREE.Vector3(), curl: 0, twist: 0, wrist: 0 },
    ] as [HandGoal, HandGoal],
  };

  /** What the box kept rises and turns in the light. */
  private treasure(k: number) {
    const t = this.box!.parts.treasure!;
    t.position.set(0, 0.05 + k * 0.17, 0.02 * k);
    t.rotation.set(
      k * 0.75,
      this.still ? 0 : k * Math.sin(this.t * 0.9) * 0.5,
      0,
    );
    t.scale.setScalar(1 + k * 0.35);
  }

  /** A free place behind the player, where a kitten can sit. */
  private catBehind() {
    const { R, world, player } = physicsRef.current!;
    const [x, y, z] = this.hold;
    let best = -1,
      way = 0,
      free = 1.4;
    for (const turn of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
      const a = Math.atan2(this.away.x, this.away.z) + turn;
      const hit = world.castRay(
        new R.Ray(
          { x, y: y + 0.35, z },
          { x: Math.sin(a), y: 0, z: Math.cos(a) },
        ),
        2.4,
        true,
        undefined,
        undefined,
        player.collider,
      );
      const far = hit?.timeOfImpact ?? 2.4,
        score = Math.min(far, 1.9) - Math.abs(turn) * 0.25;
      if (score > best) {
        best = score;
        way = a;
        free = far;
      }
    }
    const far = Math.min(1.5, Math.max(0.6, free - 0.3));
    this.catAt.set(x + Math.sin(way) * far, y, z + Math.cos(way) * far);
    this.kitten.place(
      {
        id: 'behind',
        at: { room: '-', u: 0, v: 0 },
        area: '-',
        pose: 'sit',
        diary: '-',
      },
      {
        position: [this.catAt.x, y, this.catAt.z],
        // It looks at the player.
        yaw: way,
        floor: y,
      },
      true,
    );
    this.toy = buildToyCamera();
    this.kitten.wear(this.toy.group);
  }
  private readonly catAt = new THREE.Vector3();

  private surprised(dt: number, gl: THREE.WebGLRenderer, all: THREE.Scene) {
    const s = useMysteryStore.getState(),
      box = this.box!,
      hands = this.armed();
    const wait = this.still ? 0 : Math.sin(this.t * 1.6);
    this.halo.material.rotation = this.still ? 0 : (this.t + 5) * 0.2;
    for (const x of [0, 1] as const)
      hands.goal[x].at.set(x ? 0.4 : -0.4, DEEP, -0.3);
    const end = (at: number) => {
      if (this.t > at) this.go('up');
    };
    this.treasure(this.surprise === 'samosa' ? 0 : 1);
    if (this.surprise === 'letter') {
      if (this.once(0.1)) {
        fxPlay('fx-mystery-flutter');
        chime('found');
        s.say('A letter', 'It has waited for you for years.', true);
      }
      end(2.6);
      return;
    }
    if (this.surprise === 'butterflies') {
      if (!this.swarm) {
        this.swarm = new PaperSwarm('butterflies', 26);
        this.world.add(this.swarm.group);
        this.atBox(0, 0.1, 0, this.swarm.group.position);
        fxPlay('fx-mystery-wings', { vital: true });
      }
      if (this.once(0.5)) {
        chime('found');
        s.say(
          'Paper butterflies!',
          'Somebody folded all of them in a boring lecture.',
          true,
        );
      }
      // The eye goes up with them a little.
      this.atBox(0.02, 0.5, 0.78, this.eyeGoal);
      this.atBox(0, 0.16 + 0.2 * smooth(this.t / 2), 0, this.aimGoal);
      this.fov = 52;
      this.swarm.update(dt);
      end(4.4);
      return;
    }
    if (this.surprise === 'samosa') {
      if (!this.samosa) {
        this.samosa = buildSamosa();
        box.group.add(this.samosa.group);
        this.samosa.group.position.set(0, 0.04, 0);
        this.swarm = new PaperSwarm('confetti', 90);
        this.world.add(this.swarm.group);
        this.atBox(0, 0.16, 0, this.swarm.group.position);
        fxPlay('fx-mystery-spring', { at: this.spot!.position, vital: true });
        fxPlay('fx-mystery-catch');
        shake(0.02, 0.35, 20);
        box.parts.treasure!.visible = false;
      }
      const swing = Math.exp(-2.1 * this.t);
      const long =
        0.17 *
        (1 - swing * Math.cos(this.t * 19) * 0.75) *
        smooth(this.t / 0.09);
      const bow = swing * Math.sin(this.t * 13) * 0.35 + 0.05 * wait;
      this.samosa.parts.spring!.scale.y = Math.max(0.01, long);
      this.samosa.parts.spring!.rotation.z = bow * 0.5;
      const head = this.samosa.parts.head!;
      head.position.set(
        -Math.sin(bow * 0.5) * long,
        Math.cos(bow * 0.5) * long,
        0,
      );
      head.rotation.set(swing * Math.sin(this.t * 17) * 0.2, 0.25 * wait, bow);
      this.atBox(0.02, 0.36, 0.7, this.eyeGoal);
      this.atBox(0, 0.23, 0, this.aimGoal);
      this.swarm!.update(dt);
      if (this.once(0.55)) {
        chime('found');
        s.say(
          'Shabash!',
          "He has waited in there since morning. The medal is yours, the samosa isn't.",
          true,
        );
      }
      end(4.6);
      return;
    }
    // A photo that was taken this minute.
    if (!this.polaroid && this.t > 0) {
      this.rig.visible = false;
      this.kitten.hide(true);
      const picture = selfPortrait(gl, all, this.hold, [
        this.catAt.x,
        this.catAt.y + 0.75,
        this.catAt.z,
      ]);
      this.kitten.hide(false);
      this.polaroidMap = picture;
      this.polaroid = new THREE.Mesh(
        new THREE.PlaneGeometry(0.2, 0.222),
        new THREE.MeshStandardMaterial({
          map: picture,
          emissiveMap: picture,
          emissive: '#ffffff',
          emissiveIntensity: 0.4,
          roughness: 0.4,
          alphaTest: 0.5,
        }),
      );
      box.group.add(this.polaroid);
      fxPlay('fx-mystery-flutter', { vital: true });
    }
    const up = smooth(this.t / 0.9);
    this.treasure(1 - up);
    this.polaroid!.position.set(0, 0.06 + 0.24 * up, 0.02 + 0.15 * up);
    this.polaroid!.rotation.set(-1.4 + 1.12 * up, (1 - up) * 4, 0.05 * wait);
    const MEW = 4,
      WHIP = 4.55,
      SNAP = 5.75;
    if (this.once(1.1)) {
      fxPlay('fx-mystery-catch');
      s.say('Wait. That is you!', 'From behind. Taken this very minute.', true);
    }
    if (this.once(MEW)) {
      s.hush();
      chime('mew', [this.catAt.x, this.catAt.y, this.catAt.z]);
    }
    if (this.t > MEW - 0.5)
      this.kitten.update(dt, this.t, this.hold[0], this.hold[1], this.hold[2]);
    if (this.once(WHIP)) {
      fxPlay('fx-mystery-turn', { vital: true });
      physicsRef.current!.player.setYaw(
        Math.atan2(this.hold[0] - this.catAt.x, this.hold[2] - this.catAt.z),
      );
    }
    if (this.t > WHIP) {
      this.quick = 9;
      this.fov = 40;
      const [x, y, z] = this.hold;
      this.eyeGoal
        .set(x, y + 0.62, z)
        .lerp(v.set(this.catAt.x, y + 0.45, this.catAt.z), 0.22);
      this.aimGoal.copy(this.catAt);
      this.aimGoal.y += 0.16;
      this.halo.visible = false;
    } else {
      this.atBox(0.01, 0.46, 0.66, this.eyeGoal);
      this.atBox(0, 0.24, 0.1, this.aimGoal);
    }
    if (this.once(SNAP)) {
      chime('shutter');
      lookTo({ white: 0.9 }, 0);
      lookTo({ white: 0 }, 0.55);
    }
    if (this.once(SNAP + 0.5))
      s.say('Biskut!', 'So it was YOU who took all the photos.');
    if (this.once(SNAP + 1.6)) chime('purr');
    end(SNAP + 3.4);
  }

  // ---- a hidden thing ----

  private show3d(dt: number) {
    const s = useMysteryStore.getState(),
      holder = this.giftHolder!,
      hands = this.armed();
    const COME = 0.75;
    if (this.once(0.02) || this.t === 0) this.toHands(NEAR_EYES);
    const k = smooth(this.t / COME);
    if (this.once(COME)) {
      const fresh = s.find(this.giftId);
      chime(fresh ? 'item' : 'glint');
      fxPlay('fx-mystery-glitter', { vital: true });
      const item = itemById.get(this.giftId)!;
      s.say(item.name, item.story);
      useMysteryStore.setState({ doing: 'hold' });
      gameInput.consume('interact');
    }
    if (
      this.t > COME + 0.7 &&
      !this.leaving &&
      (this.tapped ||
        gameInput.isHeld('interact') ||
        gameInput.axes().forward !== 0 ||
        this.t > 9)
    ) {
      this.leaving = 0.0001;
      this.tapped = false;
      fxPlay('fx-mystery-pocket');
      s.hush();
    }
    if (this.leaving) this.leaving += dt;
    const go = smooth(this.leaving / 0.45);
    // From its place into the hand, then into the pocket.
    const middle = v2.set(0.015, 0.012 - 0.5 * go, -0.5);
    v.copy(this.giftFrom)
      .applyMatrix4(this.view)
      .divideScalar(NEAR_EYES)
      .lerp(middle, k);
    v.y +=
      Math.sin(Math.PI * k) * 0.12 +
      (this.still ? 0 : Math.sin(this.t * 2) * 0.004);
    holder.position.copy(v);
    const own = holder.userData.size as number;
    holder.scale.setScalar(
      own * (0.24 / NEAR_EYES + (0.19 - 0.24 / NEAR_EYES) * k),
    );
    // To both sides, never quite round: cards and tickets have an empty back.
    holder.rotation.y = this.still ? 0.4 : Math.sin(this.t * 1.15) * 0.8;
    const beat = this.gift!.parts.beat;
    if (beat && !this.still)
      beat.scale.setScalar(1 + Math.sin(this.t * 5) * 0.06);
    this.sparkle(v, k * (1 - go), 1);
    // An open palm below it.
    const { goal } = hands;
    goal[1].at.set(0.05, -0.133 - 0.45 * (1 - k) - 0.5 * go, -0.47);
    goal[1].curl = 0.22;
    goal[1].twist = -1.45;
    goal[1].wrist = -0.25;
    goal[0].at.set(-0.34, DEEP, -0.2);
    if (this.leaving > 0.45) {
      this.giftId = '';
      this.gift!.dispose();
      holder.removeFromParent();
      this.gift = this.giftHolder = undefined;
      this.sparks.forEach((x) => (x.visible = false));
      useMysteryStore.setState({ doing: 'walk' });
      this.go(this.hunt ? 'walk' : 'none');
    }
  }

  /** A big soft light behind `at` and small ones around it. */
  private sparkle(at: THREE.Vector3, k: number, wide: number) {
    this.sparks.forEach((x, i) => {
      x.visible = k > 0.01;
      if (!x.visible) return;
      if (i === 0) {
        x.position.copy(at);
        x.position.z -= 0.06;
        x.scale.setScalar(0.62 * wide * k);
        x.material.opacity = 0.75 * k;
        x.material.rotation = this.still ? 0 : this.t * 0.35;
        return;
      }
      const a = i * 0.785 + (this.still ? 0 : this.t * (0.5 + 0.08 * i)),
        r = (0.12 + 0.02 * (i % 3)) * wide;
      x.position.set(
        at.x + Math.cos(a) * r,
        at.y + Math.sin(a * 1.3 + i) * r * 0.8,
        at.z + Math.sin(a) * 0.05,
      );
      const shine = this.still
        ? 0.5
        : Math.max(0, Math.sin(this.t * 4.2 + i * 1.9)) ** 3;
      x.scale.setScalar((0.03 + 0.045 * shine) * wide);
      x.material.opacity = shine * k;
      x.material.rotation = i;
    });
  }

  // ---- camera and drawing ----

  /** World to eyes, as the camera stands now. */
  private readonly view = new THREE.Matrix4();

  private see(dt: number, camera: THREE.PerspectiveCamera) {
    if (this.weight > 0) {
      if (this.weight < 0.06 || this.phase === 'kneel') {
        this.eye.copy(this.eyeGoal);
        this.aim.copy(this.aimGoal);
      } else {
        const k = 1 - Math.exp(-dt * this.quick);
        this.eye.lerp(this.eyeGoal, k);
        this.aim.lerp(this.aimGoal, k);
      }
      v.copy(this.eye);
      if (!this.still) v.y += Math.sin(this.t * 1.4) * 0.003;
      q.setFromRotationMatrix(m.lookAt(v, this.aim, UP));
      camera.position.lerp(v, this.weight);
      camera.quaternion.slerp(q, this.weight);
      const s = fx.shake;
      if (s.left > 0) {
        const power = s.strength * (s.left / s.long) ** 2;
        camera.position.y += power * Math.sin(this.t * s.speed * 1.7);
        camera.rotateZ(power * 0.3 * Math.sin(this.t * s.speed * 1.1));
      }
    }
    const fov = this.fov0 + (this.fov - this.fov0) * this.weight;
    if (this.fov0 && Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    if (this.weight === 0) this.fov0 = 0;
    camera.updateMatrixWorld();
    this.view.copy(camera.matrixWorld).invert();
  }

  private draw(dt: number) {
    const step = useMysteryStore.getState().hunt?.step ?? 0;
    const { photo } = this;
    if (photo) {
      photo.update(dt);
      const flying = this.phase === 'found' ? this.next : -1;
      photo.pieces.forEach((piece, i) => {
        const n = this.now[i]!;
        const lies =
          step < 3 &&
          i === step + 1 &&
          (this.phase === 'kneel' ||
            this.phase === 'search' ||
            this.phase === 'rise');
        piece.visible =
          this.phase !== 'none' &&
          this.phase !== 'gift' &&
          (i <= step || i === flying || lies) &&
          n.at.y > -0.7;
        piece.position.copy(n.at);
        piece.quaternion.copy(n.turn);
        piece.scale.setScalar(n.size);
      });
      // The tape stays on the whole photo while it is carried.
      if (step >= PIECES && this.phase !== 'tape') {
        const a = this.now[0]!,
          b = this.now[3]!;
        v.addVectors(a.at, b.at).multiplyScalar(0.5);
        for (let i = 0; i < 3; i += 1) {
          this.strip(i, 1, a.size, v, a.turn);
          this.tapes[i]!.visible = photo.pieces[0]!.visible;
        }
      } else if (step < PIECES) this.tapes.forEach((x) => (x.visible = false));
    } else this.tapes.forEach((x) => (x.visible = false));
    if (this.hands) {
      this.hands.group.scale.setScalar(this.handSize);
      if (this.phase === 'none') this.hands.hide();
      else this.hands.update(dt, this.phase === 'search' ? 26 : 13);
    }
  }

  dispose() {
    this.rest();
    this.stop();
    this.back();
    this.photo?.dispose();
    this.hands?.dispose();
    this.tapeShape.dispose();
    this.tapePaint.dispose();
    this.halo.material.dispose();
    this.halo.removeFromParent();
    this.sparks.forEach((x) => x.material.dispose());
    this.rig.removeFromParent();
  }
}

/** What Zaryab wrote on the pieces of an ordinary day. */
const LINES = [
  'One more. You look properly, I like that.',
  'Half the photo? More than half! Go on.',
  'The last piece. Only something to stick them is missing.',
];

/** Strips of tape on the front of the whole photo: start, length, direction. */
const STRIPS: readonly {
  from: readonly [number, number];
  long: number;
  way: number;
}[] = [
  { from: [0.004, PIECE_H * 0.97], long: PIECE_H * 1.94, way: -Math.PI / 2 },
  { from: [-PIECE_W * 0.97, -0.004], long: PIECE_W * 1.94, way: 0.012 },
  { from: [PIECE_W * 0.3, PIECE_H * 0.36], long: 0.1, way: -2.2 },
];

export const surpriseOf = (hunt: Hunt | undefined): Surprise => {
  if (hunt?.id === 'final') return 'letter';
  const day = Number(/\d+/.exec(hunt?.id ?? '')?.[0] ?? 0);
  return (['you', 'samosa', 'butterflies'] as const)[day % 3]!;
};

const copyPose = (to: Pose, from: Pose) => {
  to.at.copy(from.at);
  to.turn.copy(from.turn);
  to.size = from.size;
};
/** Paper between thumb and fingers: the wrist from its edge, and the fingers. */
export const GRIP = {
  out: 0.05,
  down: 0.035,
  near: 0.055,
  curl: 0.35,
  twist: 0,
  wrist: -0.45,
};
const hold = (hand: HandGoal) => {
  hand.curl = GRIP.curl;
  hand.twist = GRIP.twist;
  hand.wrist = GRIP.wrist;
};
/** The short way round. */
const turnTo = (from: number, to: number, k: number) =>
  from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;
