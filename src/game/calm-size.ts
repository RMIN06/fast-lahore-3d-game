import type { WebGLRenderer } from 'three';

/** Longest wait for the chip (pictures). */
const MOST = 8;

/**
 * Gives the canvas a new size without a stop. The browser can only do that when the
 * graphics chip has finished the pictures that wait in its row; with a slow chip those
 * are several, and the game stood still for them. So nothing new is drawn on the screen
 * until they are done (they are being shown meanwhile), and then the size changes.
 * Drawing into textures goes on.
 */
export class CalmSize {
  private change: (() => void) | undefined;
  private fence: WebGLSync | null = null;
  private count = 0;
  private readonly render: WebGLRenderer['render'];

  constructor(private readonly gl: WebGLRenderer) {
    this.render = gl.render;
  }

  get busy(): boolean {
    return this.change !== undefined;
  }

  /** `change` is called by `step` in the first picture for which the chip is free. */
  begin(change: () => void): void {
    this.end();
    const { gl, render } = this;
    const context = gl.getContext() as WebGL2RenderingContext;
    this.change = change;
    this.count = 0;
    this.fence = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
    context.flush();
    gl.render = (scene, camera) => {
      if (gl.getRenderTarget()) render.call(gl, scene, camera);
    };
  }

  /** Once in every picture, before it is drawn. */
  step(): void {
    const { change, fence } = this;
    if (!change) return;
    this.count += 1;
    const context = this.gl.getContext() as WebGL2RenderingContext;
    const done =
      !fence ||
      context.getSyncParameter(fence, context.SYNC_STATUS) ===
        context.SIGNALED;
    if (!done && this.count < MOST) return;
    this.end();
    change();
  }

  /** Draws again as always; a change that waits is dropped. */
  end(): void {
    if (!this.change) return;
    if (this.fence)
      (this.gl.getContext() as WebGL2RenderingContext).deleteSync(this.fence);
    this.fence = null;
    this.change = undefined;
    this.gl.render = this.render;
  }
}
