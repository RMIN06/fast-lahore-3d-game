import {
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import type { Object3D, PerspectiveCamera } from 'three';
import type { Roll } from './roll';

// The phone in your hand while you run: Zain sits in class, holds his own phone
// over the shoulder of the row in front and films the register being read.

const W = 300,
  H = 600;

const rounded = (
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) => {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
};

export class RushPhone {
  readonly group = new Group();
  private readonly canvas: HTMLCanvasElement | undefined;
  private readonly map: CanvasTexture | undefined;
  private readonly mesh: Mesh | undefined;
  private shown = 0;
  private shake = 0;
  private clock = 0;

  constructor(
    parent: Object3D,
    private readonly shirt: string,
    private readonly teacher: string,
  ) {
    this.group.name = 'rush-phone';
    if (typeof document === 'undefined') return;
    this.canvas = document.createElement('canvas');
    this.canvas.width = W;
    this.canvas.height = H;
    this.map = new CanvasTexture(this.canvas);
    this.map.colorSpace = SRGBColorSpace;
    this.map.anisotropy = 4;
    this.mesh = new Mesh(
      new PlaneGeometry(1, H / W),
      new MeshBasicMaterial({
        map: this.map,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.mesh.renderOrder = 900;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
    this.group.visible = false;
    parent.add(this.group);
  }

  /** It buzzes in the hand. */
  buzz() {
    this.shake = 1;
  }

  /** Follows the camera; `bob`: the step, `seen`: whether it is up. */
  update(dt: number, camera: PerspectiveCamera, bob: number, seen: boolean) {
    if (!this.mesh) return;
    this.clock += dt;
    this.shown += (Number(seen) - this.shown) * (1 - Math.exp(-dt * 7));
    this.shake *= Math.exp(-dt * 3);
    this.group.visible = this.shown > 0.02;
    if (!this.group.visible) return;
    const d = 0.5,
      h = Math.tan((camera.fov * Math.PI) / 360) * d,
      w = h * camera.aspect;
    this.group.position.copy(camera.position);
    this.group.quaternion.copy(camera.quaternion);
    const size = h * 0.56;
    this.mesh.scale.setScalar(size);
    const buzz = Math.sin(this.clock * 90) * this.shake * 0.012;
    this.mesh.position.set(
      -w + size * 0.68 + buzz * h,
      -h + size * 1.1 - (1 - this.shown) * size * 2.6 + bob * h * 0.03,
      -d,
    );
    this.mesh.rotation.set(-0.05, 0.16, 0.05 + bob * 0.012 + buzz);
  }

  /** What Zain films: drawn again when a name is read. */
  draw(roll: Roll, me: string, note?: string) {
    const g = this.canvas?.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, W, H);
    rounded(g, 2, 2, W - 4, H - 4, 40);
    g.fillStyle = '#0b0c12';
    g.fill();
    g.save();
    rounded(g, 13, 13, W - 26, H - 26, 30);
    g.clip();
    g.fillStyle = '#10142e';
    g.fillRect(0, 0, W, H);
    this.film(g);
    // The call.
    g.fillStyle = 'rgba(8,10,24,.72)';
    g.fillRect(0, 0, W, 50);
    g.fillStyle = '#ff5b4d';
    g.beginPath();
    g.arc(34, 34, 6, 0, 7);
    g.fill();
    g.fillStyle = '#fff';
    g.textAlign = 'left';
    g.font = '700 19px system-ui, sans-serif';
    g.fillText('Zain · in class', 48, 41);

    const top = 268;
    const you = roll.calls > 0;
    const rows: { n: number; name: string; state: string }[] = [];
    const now = you ? roll.mine : roll.read - 1;
    for (let i = Math.max(0, now - 2); i <= now + 2; i += 1)
      if (roll.names[i] !== undefined && rows.length < 5)
        rows.push({
          n: i + 1,
          name: roll.names[i]!,
          state: i < now ? 'done' : i === now ? 'now' : 'next',
        });
    rows.forEach((r, i) => {
      const y = top + i * 46;
      const mine = r.n === roll.mine + 1;
      if (r.state === 'now') {
        g.fillStyle = mine ? '#ff5b4d' : '#2b3a7c';
        rounded(g, 20, y, W - 40, 42, 9);
        g.fill();
      }
      g.globalAlpha = r.state === 'next' && !mine ? 0.55 : 1;
      g.fillStyle = mine && r.state !== 'now' ? '#ffc978' : '#fff';
      g.font = `${r.state === 'now' || mine ? 800 : 500} 24px system-ui, sans-serif`;
      g.fillText(`${r.n}. ${mine ? me : r.name}`, 32, y + 30);
      if (r.state === 'done') {
        g.fillStyle = '#7fe3a4';
        g.textAlign = 'right';
        g.fillText('P', W - 34, y + 30);
        g.textAlign = 'left';
      }
      g.globalAlpha = 1;
    });
    const left = roll.mine - roll.read;
    g.textAlign = 'center';
    g.fillStyle = you || left < 5 ? '#ff5b4d' : '#ffc978';
    rounded(g, 20, H - 82, W - 40, 50, 12);
    g.fill();
    g.fillStyle = '#14162b';
    g.font = '800 22px system-ui, sans-serif';
    g.fillText(
      note ??
        (you
          ? `Call ${roll.calls} of 3!`
          : left === 1
            ? 'You are next!'
            : `${left} names to yours`),
      W / 2,
      H - 49,
    );
    g.restore();
    this.map!.needsUpdate = true;
  }

  /** Board, teacher and register over the heads of the row in front. */
  private film(g: CanvasRenderingContext2D) {
    g.save();
    g.beginPath();
    g.rect(0, 0, W, 256);
    g.clip();
    g.translate(W / 2, 140);
    g.rotate(Math.sin(this.clock * 3) * 0.05 - 0.03);
    g.translate(-W / 2, -140);
    g.fillStyle = '#c9c3b5';
    g.fillRect(-30, -30, W + 60, 340);
    g.fillStyle = '#8d8272';
    g.fillRect(-30, 178, W + 60, 130);
    g.fillStyle = '#f5f6f4';
    g.fillRect(24, 62, 150, 88);
    g.strokeStyle = '#3a56a8';
    g.lineWidth = 3;
    for (let i = 0; i < 4; i += 1) {
      g.beginPath();
      g.moveTo(36, 80 + i * 17);
      g.lineTo(94 + ((i * 37) % 60), 80 + i * 17);
      g.stroke();
    }
    // The teacher: head down in the register.
    g.fillStyle = this.shirt;
    rounded(g, 192, 116, 62, 110, 20);
    g.fill();
    g.fillStyle = '#b07c55';
    g.beginPath();
    g.ellipse(223, 96, 18, 22, 0, 0, 7);
    g.fill();
    g.fillStyle = '#1c1613';
    g.beginPath();
    g.ellipse(223, 84, 20, 15, 0, 0, 7);
    g.fill();
    g.fillStyle = '#7b2b2b';
    g.fillRect(200, 146, 46, 30);
    g.fillStyle = '#f7f4ea';
    g.fillRect(203, 143, 40, 26);
    // Heads in front of the lens.
    for (const [x, y, r, c] of [
      [40, 236, 40, '#211a17'],
      [132, 250, 44, '#2a211c'],
      [262, 252, 42, '#171311'],
    ] as const) {
      g.fillStyle = c;
      g.beginPath();
      g.ellipse(x, y, r * 0.8, r, 0, 0, 7);
      g.fill();
    }
    g.fillStyle = 'rgba(8,10,24,.62)';
    g.font = '600 15px system-ui, sans-serif';
    const w = g.measureText(this.teacher).width;
    g.restore();
    g.fillStyle = 'rgba(8,10,24,.7)';
    rounded(g, 20, 224, w + 20, 26, 8);
    g.fill();
    g.fillStyle = '#fff';
    g.font = '600 15px system-ui, sans-serif';
    g.textAlign = 'left';
    g.fillText(this.teacher, 30, 242);
  }

  dispose() {
    this.group.removeFromParent();
    this.mesh?.geometry.dispose();
    (this.mesh?.material as MeshBasicMaterial | undefined)?.dispose();
    this.map?.dispose();
  }
}
