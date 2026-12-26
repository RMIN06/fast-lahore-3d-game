import * as THREE from 'three';
import { useMiniGameStore } from '../../state/minigame-store';
import { freeMouse } from '../../state/mouse-lock';
import { prefersStill } from '../../ui/motion';
import type { MiniGameContext } from '../types';

// For games seen from a fixed place with a free mouse: the ray under the
// pointer, clicks, keys, and a camera that glides between views. The table
// games have their own version of this with a table (board/seat.ts).

export interface PointingHandlers {
  move?(ray: THREE.Ray): void;
  press?(ray: THREE.Ray): void;
  release?(ray: THREE.Ray): void;
  /** Right mouse button held: how far it moved (pixels). */
  turn?(dx: number, dy: number): void;
  wheel?(sign: number): void;
  /** A key by its place on the keyboard; true when used. */
  key?(code: string, again: boolean): boolean;
}

export interface Shot {
  at: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

const typing = (t: EventTarget | null) =>
  t instanceof HTMLInputElement ||
  t instanceof HTMLTextAreaElement ||
  t instanceof HTMLSelectElement;

/** The start card or the Esc menu is open: keys and clicks are for it. */
const signOpen = () => {
  const { card, menu } = useMiniGameStore.getState();
  return Boolean(card) || menu;
};

export class Pointing {
  readonly camera: THREE.PerspectiveCamera;
  private readonly canvas: HTMLCanvasElement | undefined;
  private readonly fov: number;
  private readonly caster = new THREE.Raycaster();
  /** −1…1 across and up the picture. */
  readonly pointer = new THREE.Vector2(9, 9);
  /** Keys that are held down now. */
  readonly held = new Set<string>();
  private turning = false;
  private readonly at = new THREE.Vector3();
  private readonly look = new THREE.Vector3();
  private filming = false;
  /** Somebody who asked for less movement gets cuts instead of glides. */
  readonly still = typeof window !== 'undefined' && prefersStill();

  constructor(
    private readonly ctx: MiniGameContext,
    private readonly handlers: PointingHandlers,
  ) {
    this.camera = ctx.camera as THREE.PerspectiveCamera;
    this.fov = this.camera.fov;
    this.canvas = ctx.renderer?.domElement;
    if (typeof window !== 'undefined') this.listen();
  }

  private listen() {
    const { ctx, canvas, handlers } = this;
    ctx.listen(window, 'keydown', (e) => {
      if (
        ctx.input.context !== 'minigame' ||
        signOpen() ||
        typing(e.target) ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      )
        return;
      if (
        (e.code === 'Enter' || e.code === 'Space') &&
        e.target instanceof HTMLButtonElement
      )
        return;
      this.held.add(e.code);
      if (handlers.key?.(e.code, e.repeat)) e.preventDefault();
    });
    ctx.listen(window, 'keyup', (e) => this.held.delete(e.code));
    ctx.listen(window, 'blur', () => this.held.clear());
    if (!canvas) return;
    freeMouse();
    // The mouse itself points: no dot in the middle of the picture.
    document.documentElement.classList.add('free-mouse');
    // A click from just before the game can still take the mouse.
    ctx.listen(document, 'pointerlockchange', freeMouse);
    const aim = (e: MouseEvent) => {
      const r = canvas.getBoundingClientRect();
      this.pointer.set(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        1 - ((e.clientY - r.top) / r.height) * 2,
      );
      return this.ray();
    };
    ctx.listen(window, 'mousemove', (e) => {
      if (this.turning) handlers.turn?.(e.movementX, e.movementY);
      else if (e.target === canvas || e.buttons & 1) handlers.move?.(aim(e));
    });
    ctx.listen(canvas, 'mousedown', (e) => {
      if (signOpen()) return;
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
        if (e.target === canvas) handlers.wheel?.(Math.sign(e.deltaY));
      },
      { passive: true },
    );
    // The world takes a click as "look around"; here the mouse stays free.
    ctx.listen(
      window,
      'click',
      (e) => e.target === canvas && e.stopPropagation(),
      { capture: true },
    );
  }

  /** World line from the eye through the mouse. */
  ray(): THREE.Ray {
    this.camera.updateMatrixWorld();
    this.caster.setFromCamera(this.pointer, this.camera);
    return this.caster.ray;
  }

  cursor(kind: '' | 'pointer' | 'grab' | 'grabbing') {
    if (this.canvas && this.canvas.style.cursor !== kind)
      this.canvas.style.cursor = kind;
  }

  /**
   * Camera towards a view. Narrow windows step back so that the same width is seen.
   * @param width Half the width that must stay in the picture, as a tangent.
   */
  film(dt: number, shot: Shot, rate = 5, width = 0) {
    const { camera } = this;
    const k = this.filming && !this.still ? 1 - Math.exp(-rate * dt) : 1;
    this.filming = true;
    this.at.lerp(shot.at, k);
    this.look.lerp(shot.look, k);
    camera.position.copy(this.at);
    camera.up.set(0, 1, 0);
    camera.lookAt(this.look);
    const tall = Math.tan((shot.fov * Math.PI) / 360);
    const need = width ? Math.max(tall, width / camera.aspect) : tall;
    const fov = Math.min(100, (Math.atan(need) * 360) / Math.PI);
    const next = camera.fov + (fov - camera.fov) * k;
    if (Math.abs(next - camera.fov) > 0.01) {
      camera.fov = next;
      camera.updateProjectionMatrix();
    }
  }

  dispose() {
    if (this.canvas) document.documentElement.classList.remove('free-mouse');
    this.cursor('');
    this.held.clear();
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
  }
}
