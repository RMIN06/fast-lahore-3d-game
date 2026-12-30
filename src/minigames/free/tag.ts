import * as THREE from 'three';

// Small signs, bubbles and gauges drawn on a canvas and shown in the scene
// facing the camera. Drawn again only when what they say has changed.

export const FONT =
  "Bahnschrift, 'DIN Alternate', 'Roboto Condensed', 'Arial Narrow', sans-serif";

/** Anything in the scene that is a gauge for playing says so in its `userData`. */
const hide = (o: THREE.Object3D) => {
  if (o.userData.gauge) o.traverse(off);
};
const show = (o: THREE.Object3D) => {
  if (o.userData.gauge) o.traverse(on);
};
const off = (o: THREE.Object3D) => o.layers.disableAll();
const on = (o: THREE.Object3D) => o.layers.set(0);
/**
 * Gauges and signs are drawn over everything: behind a start card or the Esc menu
 * they would shine through. The game itself may go on showing and hiding them.
 */
export function gauges(root: THREE.Object3D, shown: boolean): void {
  root.traverse(shown ? show : hide);
}

export class Tag {
  readonly sprite: THREE.Sprite;
  private readonly canvas: HTMLCanvasElement | undefined;
  private readonly texture: THREE.CanvasTexture | undefined;
  private key = '';

  /** @param width Width in the scene (m); the height follows the canvas. */
  constructor(
    readonly w: number,
    readonly h: number,
    width: number,
    order = 20,
  ) {
    const material = new THREE.SpriteMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      fog: false,
    });
    if (typeof document !== 'undefined') {
      this.canvas = document.createElement('canvas');
      this.canvas.width = w;
      this.canvas.height = h;
      this.texture = new THREE.CanvasTexture(this.canvas);
      this.texture.colorSpace = THREE.SRGBColorSpace;
      this.texture.anisotropy = 4;
      material.map = this.texture;
    }
    this.sprite = new THREE.Sprite(material);
    this.sprite.renderOrder = order;
    this.sprite.userData.gauge = true;
    this.size(width);
  }

  size(width: number) {
    this.sprite.scale.set(width, (width * this.h) / this.w, 1);
  }

  /** `key` names what is drawn: the same key draws nothing new. */
  draw(key: string, paint: (c: CanvasRenderingContext2D) => void) {
    if (key === this.key) return;
    this.key = key;
    const c = this.canvas?.getContext('2d');
    if (!c || !this.texture) return;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.w, this.h);
    paint(c);
    this.texture.needsUpdate = true;
  }

  dispose() {
    this.texture?.dispose();
    this.sprite.material.dispose();
    this.sprite.removeFromParent();
  }
}

/** Dark plate with a key and a word: how to use a thing. */
export function drawKey(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  key: string,
  word: string,
  lit: boolean,
) {
  c.beginPath();
  c.roundRect(2, 2, w - 4, h - 4, 14);
  c.fillStyle = lit ? '#ffc978' : '#0c1130e6';
  c.fill();
  c.lineWidth = 2;
  c.strokeStyle = lit ? '#fff3d6' : '#f3eee466';
  c.stroke();
  c.textBaseline = 'middle';
  let x = 12;
  if (key) {
    c.font = `700 ${h * 0.5}px ${FONT}`;
    const box = Math.max(h * 0.66, c.measureText(key).width + h * 0.3);
    c.beginPath();
    c.roundRect(8, h * 0.17, box, h * 0.66, 8);
    c.fillStyle = lit ? '#0c1130' : '#f3eee4';
    c.fill();
    c.fillStyle = lit ? '#ffc978' : '#0c1130';
    c.textAlign = 'center';
    c.fillText(key, 8 + box / 2, h * 0.53);
    x = 8 + box + 10;
  }
  c.textAlign = 'left';
  c.fillStyle = lit ? '#0c1130' : '#f3eee4';
  // Long words get smaller letters instead of losing their end.
  let size = h * 0.5;
  do c.font = `600 ${size}px ${FONT}`;
  while (c.measureText(word).width > w - x - 10 && (size -= 1) > 8);
  c.fillText(word, x, h * 0.53);
}

/** Soft round puffs that rise and fade: steam, smoke, a little dust. */
export class Puffs {
  readonly points: THREE.Points;
  private readonly at: Float32Array;
  private readonly tint: Float32Array;
  private readonly move: Float32Array;
  private readonly life: Float32Array;
  private readonly strength: Float32Array;
  private next = 0;
  private readonly texture: THREE.CanvasTexture | undefined;

  constructor(
    private readonly n = 64,
    size = 0.17,
  ) {
    this.at = new Float32Array(n * 3).fill(-99);
    this.tint = new Float32Array(n * 3);
    this.move = new Float32Array(n * 3);
    this.life = new Float32Array(n * 2);
    this.strength = new Float32Array(n * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.at, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.tint, 3));
    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      const c = canvas.getContext('2d')!;
      const r = c.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, '#ffffffff');
      r.addColorStop(0.45, '#ffffff66');
      r.addColorStop(1, '#ffffff00');
      c.fillStyle = r;
      c.fillRect(0, 0, 64, 64);
      this.texture = new THREE.CanvasTexture(canvas);
    }
    // Added light: fading is a matter of the colour going to black.
    this.points = new THREE.Points(
      g,
      new THREE.PointsMaterial({
        size,
        map: this.texture ?? null,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 12;
  }

  add(
    x: number,
    y: number,
    z: number,
    color: THREE.Color,
    seconds = 1.4,
    up = 0.22,
    spread = 0.04,
  ) {
    const i = this.next;
    this.next = (i + 1) % this.n;
    this.at.set([x, y, z], i * 3);
    this.move.set(
      [
        (Math.random() - 0.5) * spread,
        up * (0.8 + 0.4 * Math.random()),
        (Math.random() - 0.5) * spread,
      ],
      i * 3,
    );
    this.strength.set([color.r, color.g, color.b], i * 3);
    this.life.set([seconds, seconds], i * 2);
  }

  update(dt: number) {
    let any = false;
    for (let i = 0; i < this.n; i += 1) {
      const left = this.life[i * 2]!;
      if (left <= 0) continue;
      any = true;
      const now = left - dt;
      this.life[i * 2] = now;
      const t = Math.max(0, now / this.life[i * 2 + 1]!),
        s = Math.min(1, (1 - t) * 5) * t;
      for (let k = 0; k < 3; k += 1) {
        const j = i * 3 + k;
        this.at[j] = this.at[j]! + this.move[j]! * dt;
        this.tint[j] = this.strength[j]! * s;
      }
      if (now <= 0) this.at[i * 3 + 1] = -99;
    }
    this.points.visible = any;
    if (!any) return;
    this.points.geometry.getAttribute('position').needsUpdate = true;
    this.points.geometry.getAttribute('color').needsUpdate = true;
  }

  dispose() {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
    this.texture?.dispose();
    this.points.removeFromParent();
  }
}

/** The walking player's body is left out of the picture; returns the way back. */
export function hideBody(from: THREE.Object3D): () => void {
  let top = from;
  while (top.parent) top = top.parent;
  const body = top.getObjectByName('player-body');
  if (!body) return () => {};
  const s = body.scale.x;
  body.scale.setScalar(1e-4);
  return () => body.scale.setScalar(s);
}
