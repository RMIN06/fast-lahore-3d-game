import {
  BoxGeometry,
  CanvasTexture,
  CircleGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SRGBColorSpace,
} from 'three';
import { gameClock } from '../../state/clock-store';
import type { FurnitureItem } from '../../systems/fixtures';
import type { ClassStage } from './stage';

// The clock on the back wall is one piece of the furniture and always shows the
// same time. In front of its face lies a dial with hands that go.

/** Middle of the face above the floor, and just in front of its painted hands (m). */
const FACE = { y: 2.5, z: 0.0263, r: 0.1345 };

export class WallClock {
  private constructor(
    private readonly hour: Mesh,
    private readonly minute: Mesh,
  ) {}

  /** The clock of this room, if it has one. */
  static of(
    stage: ClassStage,
    furniture: readonly FurnitureItem[],
  ): WallClock | undefined {
    const { room } = stage;
    const item = furniture.find(
      (i) => i.model === 'wall_clock' && i.spaceId === room.spaceId,
    );
    if (!item || typeof document === 'undefined') return undefined;
    const dx = item.position[0] - room.origin[0],
      dz = item.position[2] - room.origin[2];
    const c = Math.cos(room.yaw),
      s = Math.sin(room.yaw);
    const g = new Group();
    g.name = 'clock-hands';
    g.position.set(c * dx - s * dz, FACE.y, s * dx + c * dz);
    // Furniture shows its front along −z, a flat shape along +z.
    g.rotation.y = item.yaw - room.yaw + Math.PI;
    const dial = new Mesh(
      stage.own(new CircleGeometry(FACE.r, 40)),
      stage.own(new MeshStandardMaterial({ map: face(stage), roughness: 0.6 })),
    );
    dial.position.z = FACE.z;
    const black = stage.own(
      new MeshStandardMaterial({ color: '#15161a', roughness: 0.5 }),
    );
    const hand = (width: number, length: number, z: number) => {
      const m = new Mesh(
        stage.own(
          new BoxGeometry(width, length, 0.0012).translate(
            0,
            length / 2 - 0.014,
            0,
          ),
        ),
        black,
      );
      m.position.z = z;
      g.add(m);
      return m;
    };
    g.add(dial);
    const clock = new WallClock(
      hand(0.01, 0.078, FACE.z + 0.0018),
      hand(0.0065, 0.118, FACE.z + 0.0036),
    );
    clock.update();
    stage.frame.add(g);
    return clock;
  }

  update() {
    const { minutes } = gameClock;
    this.hour.rotation.z = -((minutes % 720) / 720) * Math.PI * 2;
    this.minute.rotation.z = -((minutes % 60) / 60) * Math.PI * 2;
  }
}

function face(stage: ClassStage) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4f2ea';
  g.fillRect(0, 0, 256, 256);
  g.translate(128, 128);
  g.fillStyle = '#17181c';
  g.font = '600 27px Bahnschrift, Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (let i = 0; i < 60; i += 1) {
    const a = (i / 60) * Math.PI * 2;
    g.save();
    g.rotate(a);
    g.fillRect(i % 5 ? -1 : -2, -122, i % 5 ? 2 : 4, i % 5 ? 6 : 12);
    g.restore();
    if (i % 5 === 0)
      g.fillText(String(i / 5 || 12), Math.sin(a) * 92, -Math.cos(a) * 92 + 2);
  }
  const t = stage.own(new CanvasTexture(c));
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
