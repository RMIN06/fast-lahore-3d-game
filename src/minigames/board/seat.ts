import * as THREE from 'three';
import { freeMouse } from '../../state/mouse-lock';
import { notchesOf, scrolls, zoomBy, zoomGoal } from '../../state/zoom';
import type { MiniGameContext } from '../types';
import type { TableSpot } from './table';

// Sitting at a table: where the player is, what the camera sees, and the mouse
// and keyboard on the board. Everything is in the table's frame (metres, y up,
// z towards the player), so games never deal with world positions.

const RAD = Math.PI / 180;
interface View {
  yaw: number;
  pitch: number;
  /** Eye to the middle of the board. */
  far: number;
  /** The eyes are lifted so far above the board: the other player is seen too. */
  tilt: number;
  fov: number;
}
const SEATED: View = {
    yaw: 0,
    pitch: 42 * RAD,
    far: 0.95,
    tilt: 13 * RAD,
    fov: 56,
  },
  ABOVE: View = { yaw: 0, pitch: 86 * RAD, far: 0.8, tilt: 0, fov: 40 };
const WAYS = ['yaw', 'pitch', 'far', 'tilt', 'fov'] as const;
const eye = new THREE.Vector3(),
  at = new THREE.Vector3();

export interface SeatHandlers {
  /** The mouse points here now; undefined when it left the board. */
  move?(ray: THREE.Ray): void;
  press?(ray: THREE.Ray): void;
  release?(ray: THREE.Ray): void;
  /** A key by its place on the keyboard (`KeyboardEvent.code`); true when used. */
  key?(code: string): boolean;
}

export class Seat {
  /** Everything on the table hangs here. */
  readonly root = new THREE.Group();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly canvas?: HTMLCanvasElement | undefined;
  private readonly before: { fov: number };
  private readonly goal: View = { ...SEATED };
  private readonly view: View = { ...SEATED };
  private readonly ray = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2(9, 9);
  private readonly toTable = new THREE.Matrix4();
  private readonly home: View;
  /** Materials the graphics card still prepares. */
  private pending: THREE.Material[] = [];
  private draw?: (renderer: THREE.WebGLRenderer, first: boolean) => boolean;
  private turning = false;
  /** 0 at the player's side of the table, 1 across from it; and where it goes. */
  private side = 0;
  private across = 0;
  /** The player's eyes in the table's frame. */
  readonly eye = new THREE.Vector3(0, 0.5, 0.5);
  /** How far the view still has to go. */
  private gap = 1;
  /** The mouse is in use (not the keyboard). */
  mouse = false;

  constructor(
    private readonly ctx: MiniGameContext,
    spot: TableSpot,
    private readonly handlers: SeatHandlers,
    /** Middle of the picture on the table: a little right, so the panel covers no squares. */
    private readonly middle = new THREE.Vector3(0.095, 0, 0.012),
    /** What this table changes about the usual view. */
    view: Partial<View> = {},
  ) {
    this.home = { ...SEATED, ...view };
    Object.assign(this.goal, this.home);
    this.goal.far *= zoomGoal('board');
    Object.assign(this.view, this.home, {
      pitch: this.home.pitch + 0.22,
      far: this.home.far + 0.5,
    });
    this.root.name = 'table-game';
    this.root.position.set(...spot.top);
    this.root.rotation.y = spot.yaw;
    this.root.updateMatrixWorld(true);
    ctx.scene.add(this.root);
    this.toTable.copy(this.root.matrixWorld).invert();
    this.camera = ctx.camera as THREE.PerspectiveCamera;
    this.before = { fov: this.camera.fov };
    // The body waits behind the stool, out of the picture.
    const [x, y, z] = spot.seat;
    ctx.player.teleport([
      x + Math.sin(spot.yaw) * 0.45,
      y,
      z + Math.cos(spot.yaw) * 0.45,
    ]);
    ctx.player.setYaw(spot.yaw);
    this.canvas = ctx.renderer?.domElement;
    if (typeof window !== 'undefined') this.listen();
    this.update(0);
  }

  private listen() {
    const { ctx, canvas, handlers } = this;
    ctx.listen(window, 'keydown', (e) => {
      const typing =
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement;
      if (
        ctx.input.context !== 'minigame' ||
        typing ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      )
        return;
      // Enter and Space on a focused button belong to that button.
      if (
        (e.code === 'Enter' || e.code === 'Space') &&
        e.target instanceof HTMLButtonElement
      )
        return;
      if (this.look(e.code) || (handlers.key?.(e.code) ?? false))
        e.preventDefault();
    });
    if (!canvas) return;
    freeMouse();
    // A click from just before the game can still take the mouse.
    ctx.listen(document, 'pointerlockchange', freeMouse);
    const aim = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      this.pointer.set(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        1 - ((e.clientY - r.top) / r.height) * 2,
      );
      this.mouse = true;
      return this.pointed();
    };
    ctx.listen(window, 'mousemove', (e) => {
      if (this.turning) {
        this.goal.yaw = THREE.MathUtils.clamp(
          this.goal.yaw - e.movementX * 0.005,
          -75 * RAD,
          75 * RAD,
        );
        this.goal.pitch = THREE.MathUtils.clamp(
          this.goal.pitch + e.movementY * 0.005,
          16 * RAD,
          88 * RAD,
        );
      } else if (e.target === canvas || e.buttons & 1) handlers.move?.(aim(e));
    });
    ctx.listen(canvas, 'mousedown', (e) => {
      if (e.button === 2) this.turning = true;
      if (e.button === 0) handlers.press?.(aim(e));
    });
    ctx.listen(window, 'mouseup', (e) => {
      if (e.button === 2) this.turning = false;
      if (e.button === 0) handlers.release?.(aim(e));
    });
    ctx.listen(
      window,
      'wheel',
      (e) => {
        if (!scrolls(e.target)) this.zoom(notchesOf(e));
      },
      { passive: true },
    );
    // The world takes a click as "look around with the mouse"; at the table the mouse stays free.
    ctx.listen(
      window,
      'click',
      (e) => e.target === canvas && e.stopPropagation(),
      { capture: true },
    );
  }

  private zoom(notches: number) {
    this.goal.far = this.home.far * zoomBy('board', notches);
  }

  /** Two players at one computer: look from the other side of the table. */
  swap(across: boolean, atOnce = false) {
    this.across = across ? 1 : 0;
    if (atOnce) this.side = this.across;
  }

  private look(code: string): boolean {
    if (code === 'KeyC') this.toggle();
    else if (code === 'Equal' || code === 'NumpadAdd') this.zoom(-1);
    else if (code === 'Minus' || code === 'NumpadSubtract') this.zoom(1);
    else return false;
    return true;
  }

  /** From the chair, or straight down on the board. */
  toggle() {
    Object.assign(this.goal, this.above ? this.home : ABOVE);
    this.goal.far = this.home.far * zoomGoal('board');
  }
  get above() {
    return this.goal.pitch > 70 * RAD;
  }

  /** The line from the eye through the mouse, in the table's frame. */
  pointed(): THREE.Ray {
    this.camera.updateMatrixWorld();
    this.ray.setFromCamera(this.pointer, this.camera);
    return this.ray.ray.applyMatrix4(this.toTable);
  }

  /** The view stands still after changing sides. */
  get settled() {
    return Math.abs(this.across - this.side) < 0.02;
  }
  /** Nothing moves the picture any more. */
  get still() {
    return this.settled && this.gap < 0.003;
  }
  /** 0 on the player's side of the table … 1 on the far side. */
  get round() {
    return this.side;
  }

  /** Mouse pointer over the board. */
  cursor(kind: '' | 'pointer' | 'grabbing') {
    if (this.canvas && this.canvas.style.cursor !== kind)
      this.canvas.style.cursor = kind;
  }

  /**
   * Shows the table once its materials are ready, so the picture never freezes
   * while the graphics card prepares them.
   * @param draw Pictures the materials need; true once they are there.
   */
  reveal(draw?: (renderer: THREE.WebGLRenderer, first: boolean) => boolean) {
    const { renderer, scene } = this.ctx;
    if (!renderer) return;
    let top: THREE.Object3D = scene;
    while (top.parent) top = top.parent;
    this.pending = [
      ...renderer.compile(this.root, this.camera, top as THREE.Scene),
    ];
    this.root.visible = false;
    draw?.(renderer, true);
    if (draw) this.draw = draw;
  }
  private showWhenReady() {
    if (this.root.visible) return;
    const { renderer } = this.ctx;
    const waits = (m: THREE.Material) => {
      const { currentProgram } = renderer!.properties.get(m) as {
        currentProgram?: { isReady(): boolean };
      };
      return currentProgram && !currentProgram.isReady();
    };
    const drawn = this.draw?.(renderer!, false) ?? true;
    this.root.visible = drawn && !this.pending.some(waits);
  }

  update(dt: number) {
    this.showWhenReady();
    const { camera, goal, view } = this;
    const k = 1 - Math.exp(-dt * (this.turning ? 22 : 5.5));
    let gap = 0;
    for (const key of WAYS) {
      const d = goal[key] - view[key];
      gap = Math.max(gap, Math.abs(d) / (key === 'fov' ? 50 : 1));
      view[key] += d * k;
    }
    this.gap = gap;
    // Narrow windows: step back until the board fits across.
    const aspect = camera.aspect || 1.6,
      far = view.far * Math.max(1, 1.36 / aspect);
    this.side += (this.across - this.side) * (1 - Math.exp(-dt * 4));
    if (Math.abs(this.across - this.side) < 0.0005) this.side = this.across;
    const round = this.side * Math.PI,
      yaw = view.yaw + round;
    camera.up.set(0, 1, 0);
    at.copy(this.middle);
    if (round) at.applyAxisAngle(camera.up, round);
    this.eye
      .set(
        Math.sin(yaw) * Math.cos(view.pitch),
        Math.sin(view.pitch),
        Math.cos(yaw) * Math.cos(view.pitch),
      )
      .multiplyScalar(far)
      .add(at);
    eye.copy(this.eye).applyMatrix4(this.root.matrixWorld);
    at.applyMatrix4(this.root.matrixWorld);
    camera.position.copy(eye);
    camera.lookAt(at);
    camera.rotateX(view.tilt);
    if (Math.abs(camera.fov - view.fov) > 0.01) {
      camera.fov = view.fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }

  dispose() {
    this.cursor('');
    this.root.removeFromParent();
    this.camera.fov = this.before.fov;
    this.camera.updateProjectionMatrix?.();
  }
}

/** Where a ray meets a standing cylinder (a chess piece); distance along the ray. */
export function hitUpright(
  ray: THREE.Ray,
  x: number,
  y: number,
  z: number,
  radius: number,
  height: number,
): number | undefined {
  const { origin: o, direction: d } = ray;
  const dx = o.x - x,
    dz = o.z - z;
  const a = d.x * d.x + d.z * d.z,
    b = dx * d.x + dz * d.z,
    c = dx * dx + dz * dz - radius * radius;
  const hits: number[] = [];
  if (a > 1e-9) {
    const q = b * b - a * c;
    if (q >= 0) {
      const t = (-b - Math.sqrt(q)) / a,
        at = o.y + d.y * t;
      if (t > 0 && at >= y && at <= y + height) hits.push(t);
    }
  }
  if (d.y < 0) {
    const t = (y + height - o.y) / d.y,
      px = o.x + d.x * t - x,
      pz = o.z + d.z * t - z;
    if (t > 0 && px * px + pz * pz <= radius * radius) hits.push(t);
  }
  return hits.length ? Math.min(...hits) : undefined;
}

/** Where a ray meets the level y. */
export function hitLevel(
  ray: THREE.Ray,
  y: number,
): [x: number, z: number] | undefined {
  if (ray.direction.y > -1e-6) return undefined;
  const t = (y - ray.origin.y) / ray.direction.y;
  return t > 0
    ? [ray.origin.x + ray.direction.x * t, ray.origin.z + ray.direction.z * t]
    : undefined;
}
