import {
  BufferAttribute,
  Color,
  Euler,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from 'three';
import type { BufferGeometry, Material, Object3D } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {
  MiniGameContext,
  MiniGameHud,
  MiniGameResult,
  Vec3,
} from '../../minigames/types';
import { Athlete } from '../../minigames/sports/athlete';
import type { Stance } from '../../minigames/sports/athlete';
import { Players } from '../../minigames/sports/players';
import { useAppStore } from '../../state/app-store';
import { useMiniGameStore } from '../../state/minigame-store';
import { npcCurtain } from '../../state/npc-store';
import { usePlayerStore } from '../../state/player-store';
import { DEFAULT_AVATAR } from '../../systems/save';
import { StorySession } from './stage';
import type { Script, Stage } from './stage';
import { coveredPerson } from '../covered';

// For stories that are one filmed scene with a start card (campus radio,
// society week): the card's camera, things merged into a few draws, the
// player's own body with hands that reach, and the way back.

/** A story with a start card: people and camera move behind the card. */
export class SceneSession extends StorySession {
  private held = false;
  constructor(
    ctx: MiniGameContext,
    script: (stage: Stage) => Script,
    private readonly wait?: {
      /** The card or the Esc menu is open: sounds of the scene stop. */
      hold(): void;
      /** The game goes on. */
      go?(): void;
    },
  ) {
    super(ctx, script);
  }

  whileCard(dt: number): void {
    if (!this.held) this.wait?.hold();
    this.held = true;
    this.stage.nextFrame();
    this.stage.update(dt);
    // The host asks who has the camera only while the game runs.
    const { active } = useMiniGameStore.getState();
    if (
      active &&
      (active.ownsCamera !== this.ownsCamera ||
        active.freeMovement !== this.freeMovement)
    )
      useMiniGameStore.setState({
        active: {
          ...active,
          ownsCamera: this.ownsCamera,
          freeMovement: this.freeMovement,
        },
      });
  }
  override update(dt: number): void {
    if (this.held) this.wait?.go?.();
    this.held = false;
    super.update(dt);
  }
  override hud(): MiniGameHud {
    return { ...super.hud(), goal: this.stage.goal || undefined };
  }
}

/**
 * The player leaves the campus for a scene of `radius` metres round `at` and is
 * put back where they were when it ends. Nobody of the campus walks through it.
 */
export function visit(s: Stage, at: Vec3, radius: number): void {
  const { player } = s.ctx;
  const feet = player.feet(),
    yaw = player.yaw();
  const store = usePlayerStore.getState();
  const { mode } = store;
  // First person: the walking body is not drawn.
  store.setMode('first');
  s.still = true;
  player.teleport(at);
  npcCurtain.current = ([x, y, z]) =>
    Math.abs(y - at[1]) < 4 && Math.hypot(x - at[0], z - at[2]) < radius;
  s.onEnd(() => {
    npcCurtain.current = undefined;
    usePlayerStore.getState().setMode(mode);
    player.teleport(feet);
    player.setYaw(yaw);
  });
}

// ------------------------------------------------------------------ things

export type Finish = 'matte' | 'satin' | 'metal' | 'glow';
const E = new Euler(),
  Q = new Quaternion(),
  P = new Vector3(),
  S = new Vector3(),
  M = new Matrix4(),
  C = new Color();

/** Collects shapes and makes one mesh of all that have the same finish. */
export class Forge {
  private readonly parts = new Map<Finish, BufferGeometry[]>();

  add(
    finish: Finish,
    shape: BufferGeometry,
    color: string,
    at: Vec3,
    turn: Vec3 = [0, 0, 0],
    size: Vec3 | number = 1,
  ): this {
    const g = shape.index ? shape.clone() : withIndex(shape.clone());
    shape.dispose();
    if (typeof size === 'number') S.setScalar(size);
    else S.set(...size);
    g.applyMatrix4(
      M.compose(P.set(...at), Q.setFromEuler(E.set(...turn, 'YXZ')), S),
    );
    C.set(color);
    const n = g.getAttribute('position').count;
    const paint = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) C.toArray(paint, i * 3);
    g.setAttribute('color', new BufferAttribute(paint, 3));
    for (const name of Object.keys(g.attributes))
      if (!['position', 'normal', 'uv', 'color'].includes(name))
        g.deleteAttribute(name);
    const list = this.parts.get(finish);
    if (list) list.push(g);
    else this.parts.set(finish, [g]);
    return this;
  }

  /** The meshes; they are freed when the story ends. */
  into(s: Stage, parent: Object3D, shadow = true): Mesh[] {
    const out: Mesh[] = [];
    this.parts.forEach((list, finish) => {
      const g = mergeGeometries(list);
      list.forEach((x) => x.dispose());
      if (!g) return;
      const mesh = new Mesh(g, FINISH[finish]());
      mesh.castShadow = mesh.receiveShadow = shadow && finish !== 'glow';
      parent.add(mesh);
      out.push(own(s, mesh));
    });
    this.parts.clear();
    return out;
  }
}
const FINISH: Record<Finish, () => Material> = {
  matte: () => new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }),
  satin: () =>
    new MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }),
  metal: () =>
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.34,
      metalness: 0.8,
    }),
  glow: () => new MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
};
const withIndex = (g: BufferGeometry) => {
  const n = g.getAttribute('position').count;
  g.setIndex(Array.from({ length: n }, (_, i) => i));
  return g;
};

/** Frees the shape and the material of a mesh when the story ends. */
export function own<T extends Mesh>(s: Stage, mesh: T): T {
  s.onEnd(() => {
    mesh.removeFromParent();
    mesh.geometry.dispose();
    for (const m of [mesh.material].flat()) m.dispose();
  });
  return mesh;
}

// ------------------------------------------------------------- the player

export const avatarOf = () =>
  useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR;

/** People of a scene who are moved joint by joint. */
export class Bodies {
  private readonly players = new Players();
  readonly all: Athlete[] = [];
  constructor(
    s: Stage,
    private readonly parent: Object3D,
  ) {
    s.onEnd(() => {
      for (const a of this.all) a.root.removeFromParent();
      this.players.dispose();
    });
  }

  add(
    id: string,
    body: 'male' | 'female',
    shirt: string,
    stance: Stance,
  ): Athlete {
    const person = coveredPerson(body);
    const a = new Athlete(
      this.players.figure({ id, body, shirt, ...(person ? { person } : {}) }),
      stance,
    );
    this.all.push(a);
    this.parent.add(a.root);
    return a;
  }

  /** The player; without a head when seen from their own eyes. */
  you(stance: Stance): Athlete {
    const avatar = avatarOf();
    const person = coveredPerson(avatar.body);
    const a = new Athlete(
      this.players.figure({
        id: 'you',
        ...(person ? { person } : {}),
        body: avatar.body,
        shirt: avatar.outfitColor,
        avatar,
      }),
      stance,
    );
    this.all.push(a);
    this.parent.add(a.root);
    return a;
  }
}

/** The own head is not in the way of the own eyes. Call it every frame. */
export function headless(a: Athlete, off = true): void {
  a.root.getObjectByName('head')?.scale.setScalar(off ? 1e-3 : 1);
}

export type { MiniGameResult };
