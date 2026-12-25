import {
  CanvasTexture,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector2,
} from 'three';
import type { Material } from 'three';
import { HAND } from './board';
import type { Seat } from './room';
import type { ClassStage } from './stage';

// The player's own desk is half a metre from the camera, so its things are
// finer than those of the class: a notebook with notes in it, a pen, a bottle
// half full of water. Own shapes; the notes are about nothing real.

const NOTES = [
  'Week 9',
  '– ask about the',
  '   last example',
  '– tables: 7, 8, 9',
  '– revise before',
  '   the quiz!',
];

/** `top`: height of the desk; `paper`: no notebook where something else lies. */
export function ownDesk(
  stage: ClassStage,
  seat: Seat,
  {
    paper = false,
    bottle: [bottleX, bottleZ] = [0.255, -0.66],
  }: { paper?: boolean; bottle?: readonly [x: number, z: number] } = {},
) {
  if (typeof document === 'undefined' || stage.room.tablet) return;
  const g = new Group();
  g.name = 'own-desk';
  g.position.set(seat.x, 0.7608, seat.z);
  const plain = (color: string, roughness: number, metalness = 0) =>
    stage.own(new MeshStandardMaterial({ color, roughness, metalness }));

  if (!paper) {
    const book = new Group();
    book.position.set(-0.03, 0, -0.5);
    book.rotation.y = 0.07;
    const cover = plain('#2f3d5c', 0.6);
    for (const side of [-1, 1]) {
      const leaf = stage.own(page(side));
      const m = new Mesh(
        leaf,
        stage.own(
          new MeshStandardMaterial({
            map: sheet(stage, side < 0),
            roughness: 0.92,
          }),
        ),
      );
      m.castShadow = m.receiveShadow = true;
      m.position.x = side * 0.0745;
      const back = new Mesh(stage.own(new PlaneGeometry(0.153, 0.214)), cover);
      back.rotation.x = -Math.PI / 2;
      back.position.set(side * 0.0765, 0.0004, 0);
      back.receiveShadow = true;
      book.add(m, back);
    }
    g.add(book);
  }

  const pen = new Group();
  const barrel = plain('#1d3f94', 0.28);
  const part = (
    geometry: ConstructorParameters<typeof Mesh>[0],
    m: Material,
    y: number,
  ) => {
    const mesh = new Mesh(stage.own(geometry!), m);
    mesh.position.y = y;
    mesh.castShadow = true;
    pen.add(mesh);
  };
  part(new CylinderGeometry(0.0042, 0.0042, 0.115, 12), barrel, 0);
  part(
    new ConeGeometry(0.0042, 0.014, 12),
    plain('#c9ccd2', 0.25, 0.8),
    0.0645,
  );
  part(new CapsuleGeometry(0.0046, 0.004, 3, 12), barrel, -0.058);
  part(
    new CylinderGeometry(0.0012, 0.0012, 0.036, 6).translate(0.0058, -0.036, 0),
    plain('#c9ccd2', 0.25, 0.8),
    0,
  );
  pen.rotation.set(-Math.PI / 2, 0, -0.5);
  pen.position.set(paper ? 0.17 : 0.165, 0.0048, -0.46);
  g.add(pen);

  const water = stage.own(
    new MeshPhysicalMaterial({
      color: '#bcdcea',
      roughness: 0.08,
      transparent: true,
      opacity: 0.42,
      clearcoat: 1,
      depthWrite: false,
    }),
  );
  const line = (list: [number, number][]) =>
    stage.own(
      new LatheGeometry(
        list.map(([x, y]) => new Vector2(x, y)),
        28,
      ),
    );
  const bottle = new Group();
  bottle.position.set(bottleX, 0, bottleZ);
  const inside = new Mesh(
    line([
      [0, 0.003],
      [0.029, 0.004],
      [0.0295, 0.104],
      [0, 0.104],
    ]),
    water,
  );
  const wall = new Mesh(
    line([
      [0, 0],
      [0.03, 0],
      [0.032, 0.006],
      [0.0315, 0.05],
      [0.0295, 0.056],
      [0.0315, 0.062],
      [0.032, 0.14],
      [0.027, 0.162],
      [0.013, 0.184],
      [0.013, 0.196],
    ]),
    water,
  );
  const cap = new Mesh(
    line([
      [0.0148, 0.188],
      [0.0148, 0.206],
      [0.013, 0.208],
      [0, 0.208],
    ]),
    plain('#2b6cb0', 0.45),
  );
  const label = new Mesh(
    stage.own(new CylinderGeometry(0.0324, 0.0324, 0.046, 28, 1, true)),
    plain('#e8eef2', 0.55),
  );
  label.position.y = 0.092;
  const band = new Mesh(
    stage.own(new CylinderGeometry(0.0326, 0.0326, 0.012, 28, 1, true)),
    plain('#2b6cb0', 0.55),
  );
  band.position.y = 0.092;
  cap.castShadow = label.castShadow = true;
  bottle.add(inside, wall, cap, label, band);
  g.add(bottle);
  stage.frame.add(g);
}

/** One half of an open notebook: flat outside, rising to the fold. */
function page(side: number) {
  const p = new PlaneGeometry(0.149, 0.208, 14, 1);
  p.rotateX(-Math.PI / 2);
  const at = p.getAttribute('position');
  for (let i = 0; i < at.count; i += 1) {
    const k = 0.5 - (side * at.getX(i)) / 0.149; // 1 at the fold
    at.setY(i, 0.0045 + 0.011 * Math.sin(Math.min(1, k * 1.25) * Math.PI) * k);
  }
  p.computeVertexNormals();
  return p;
}

function sheet(stage: ClassStage, written: boolean) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 715;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f8f6ee';
  g.fillRect(0, 0, 512, 715);
  g.fillStyle = '#a9bfe0';
  for (let y = 92; y < 700; y += 37) g.fillRect(0, y, 512, 1.6);
  g.fillStyle = '#d98b8b';
  g.fillRect(written ? 60 : 44, 0, 1.8, 715);
  if (written) {
    g.fillStyle = '#23357a';
    g.font = `34px ${HAND}`;
    NOTES.forEach((l, i) => g.fillText(l, 78, 84 + i * 74));
  }
  const t = stage.own(new CanvasTexture(c));
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
