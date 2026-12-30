import {
  BoxGeometry,
  CanvasTexture,
  Color,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import {
  furnitureMaterials,
  furnitureParts,
  loadFurniture,
} from '../realism/furniture';
import type { FurnitureKind } from '../systems/fixtures';

// The wrong class: a classroom of the film's own, no room of the campus. In its own
// metres: x to the right, z away from the board. The sky lights it: its ceiling throws no
// shadow.

export interface Classroom {
  group: Group;
  door: Group;
  /** Chairs: x, z. */
  seats: readonly (readonly [number, number])[];
  dispose(): void;
}
const WALL = 0xf3dfb8,
  BAND = 0x12867c;
const CHAIRS = [0x1f4fc4, 0xde6a1c, 0x12868c] as const;

function board(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 400;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fbfbf6';
  g.fillRect(0, 0, 1024, 400);
  g.strokeStyle = '#8f98a3';
  g.lineWidth = 14;
  g.strokeRect(0, 0, 1024, 400);
  g.fillStyle = '#1f4fc4';
  g.font = '92px "Protest Strike"';
  g.fillText('FLUID MECHANICS', 60, 130);
  g.fillStyle = '#c22f79';
  g.font = '700 46px Figtree';
  g.fillText('Attendance = marks', 64, 210);
  g.strokeStyle = '#17786f';
  g.lineWidth = 7;
  g.beginPath();
  for (let x = 0; x < 420; x += 4)
    g.lineTo(70 + x, 310 + Math.sin(x / 26) * 32);
  g.stroke();
  g.fillStyle = '#2d2f33';
  g.fillText('P + ½ρv² = ?', 600, 320);
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

export async function makeRoom(): Promise<Classroom> {
  await loadFurniture();
  const group = new Group();
  const paints = new Map<number, MeshStandardMaterial>();
  const paint = (colour: number, roughness: number) => {
    let m = paints.get(colour);
    if (!m)
      paints.set(
        colour,
        (m = new MeshStandardMaterial({ color: colour, roughness })),
      );
    return m;
  };
  const box = (
    [x0, x1]: readonly [number, number],
    [y0, y1]: readonly [number, number],
    [z0, z1]: readonly [number, number],
    colour: number,
    rough = 0.85,
    parent: Object3D = group,
  ) => {
    const m = new Mesh(
      new BoxGeometry(x1 - x0, y1 - y0, z1 - z0),
      paint(colour, rough),
    );
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
  };
  // Down into the lawn: no gap is seen under it.
  box([-5, 5], [-1, 0], [-0.2, 9], 0xb98a63, 0.35);
  for (const z of [
    [-0.2, 0],
    [9, 9.2],
  ] as const) {
    box([-5.2, 5.2], [0, 1], z, BAND);
    box([-5.2, 5.2], [1, 3.4], z, WALL);
  }
  // Windows towards the morning sun.
  box([5, 5.2], [0, 1], [0, 9], BAND);
  box([5, 5.2], [2.7, 3.4], [0, 9], WALL);
  for (const z of [
    [0, 0.8],
    [2.6, 3.4],
    [5.2, 6],
    [7.8, 9],
  ] as const)
    box([5, 5.2], [1, 2.7], z, WALL);
  for (const z of [0.8, 3.4, 6]) {
    const frame = 0x4a4f57;
    for (const x of [0, 0.88, 1.74])
      box([5.06, 5.12], [1, 2.7], [z + x, z + x + 0.06], frame, 0.5);
    for (const y of [1, 1.95, 2.64])
      box([5.06, 5.12], [y, y + 0.06], [z, z + 1.8], frame, 0.5);
  }
  const flat = (
    color: Color,
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
  ) => {
    const m = new Mesh(
      new PlaneGeometry(w, d),
      new MeshBasicMaterial({ color }),
    );
    m.rotation.x = Math.PI / 2;
    m.position.set(x, y, z);
    group.add(m);
  };
  flat(new Color(0xcfc0a2), 0, 3.4, 4.5, 10.4, 9.4);
  for (const x of [-2.5, 2.5])
    for (const z of [2.2, 4.8, 7.4])
      flat(new Color(1.6, 1.55, 1.4), x, 3.38, z, 1.2, 0.3);
  // The side of the door.
  for (const z of [
    [0, 1],
    [2.3, 9],
  ] as const) {
    box([-5.2, -5], [0, 1], z, BAND);
    box([-5.2, -5], [1, 3.4], z, WALL);
  }
  box([-5.2, -5], [2.3, 3.4], [1, 2.3], WALL);
  const lit = new Mesh(
    new PlaneGeometry(6, 5),
    // Brighter than white: the morning outside.
    new MeshBasicMaterial({ color: new Color(2.4, 2, 1.4) }),
  );
  lit.position.set(-7.5, 1.5, 1.6);
  lit.rotation.y = Math.PI / 2;
  group.add(lit);
  const door = new Group();
  door.position.set(-5.05, 0, 1);
  box([-0.03, 0.03], [0.02, 2.28], [0, 1.28], 0xe2573f, 0.5, door);
  group.add(door);

  const looks = furnitureMaterials();
  const put = (
    kind: FurnitureKind,
    spots: readonly (readonly [number, number, number])[],
  ) => {
    for (const { leaf, geometry } of furnitureParts(kind, 'near')) {
      const m = new InstancedMesh(
        geometry,
        looks.list[leaf ? 1 : 0],
        spots.length,
      );
      // The game's own chairs use the same shape (minigames/world/flow.ts).
      m.userData.shared = true;
      const o = new Object3D();
      spots.forEach(([x, z, yaw], i) => {
        o.position.set(x, 0, z);
        o.rotation.y = yaw;
        o.updateMatrix();
        m.setMatrixAt(i, o.matrix);
        m.setColorAt(i, new Color(CHAIRS[i % 3]!));
      });
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      group.add(m);
    }
  };
  const seats = [3.4, 4.8, 6.2].flatMap((z) =>
    [-3, -1.5, 0.2, 1.7, 3.3].map((x) => [x, z] as const),
  );
  put(
    'chair_tablet',
    seats.map(([x, z]) => [x, z, 0]),
  );
  put('desk_teacher', [[3.2, 1.3, Math.PI]]);
  const map = board(),
    white = new Mesh(
      new PlaneGeometry(4.1, 1.6),
      new MeshStandardMaterial({ map, roughness: 0.4 }),
    );
  white.position.set(0.3, 1.85, 0.02);
  white.receiveShadow = true;
  group.add(white);
  return {
    group,
    door,
    seats,
    dispose() {
      map.dispose();
      looks.dispose();
      group.traverse((o) => o instanceof InstancedMesh && o.dispose());
    },
  };
}
