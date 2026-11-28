import { useEffect, useMemo } from 'react';
import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { loadedCampus } from '../world/campus';
import { entranceSigns, lawnTrees, noticeBoards } from '../world/props';
import { useDebugStore } from '../state/debug-store';
import { taskData } from '../state/task-store';

// M13 props: entrance signs (block names from campus.json), notice boards
// and lawn trees. Instanced where repeated; placeholders turn red with
// Confidence colours (their positions are generated).

const PLACEHOLDER = '#ee6f6f';

/** Sign face: the block name on a dark board (canvas, own work). */
function signTexture(text: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1d2a33';
  ctx.fillRect(0, 0, 512, 96);
  ctx.strokeStyle = '#c9a24a';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, 500, 84);
  ctx.fillStyle = '#f3ead2';
  ctx.font = 'bold 40px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 50, 480);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export function Props() {
  const confidenceColors = useDebugStore((s) => s.confidenceColors);
  const built = useMemo(() => {
    const { campus } = loadedCampus;
    const root = new Group();
    root.name = 'props';
    const dummy = new Object3D();
    const disposables: { dispose: () => void }[] = [];
    const tintable: MeshStandardMaterial[] = [];

    // Trees: trunk + canopy, one instanced mesh each.
    const benches = taskData()
      .fixtures.filter((f) => f.kind === 'bench' && f.areaId)
      .map((f) => [f.position[0], f.position[2]] as [number, number]);
    const trees = lawnTrees(campus, benches);
    const trunkGeo = new CylinderGeometry(0.16, 0.22, 2.6, 7).translate(
      0,
      1.3,
      0,
    );
    const canopyGeo = new IcosahedronGeometry(2.1, 1).translate(0, 3.9, 0);
    const trunkMat = new MeshStandardMaterial({
      color: '#6b4a32',
      roughness: 1,
    });
    const canopyMat = new MeshStandardMaterial({
      color: '#3f6f3a',
      roughness: 0.95,
      flatShading: true,
    });
    tintable.push(trunkMat, canopyMat);
    const trunks = new InstancedMesh(trunkGeo, trunkMat, trees.length);
    const canopies = new InstancedMesh(canopyGeo, canopyMat, trees.length);
    trees.forEach((t, i) => {
      dummy.position.set(t.position[0], 0, t.position[1]);
      dummy.rotation.set(0, i * 1.7, 0);
      dummy.scale.setScalar(t.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);
      canopies.setMatrixAt(i, dummy.matrix);
    });
    trunks.name = 'trees:trunks';
    canopies.name = 'trees:canopies';
    canopies.castShadow = trunks.castShadow = true;
    root.add(trunks, canopies);
    disposables.push(trunkGeo, canopyGeo, trunkMat, canopyMat);

    // Notice boards beside each entrance: frame, board and pinned papers
    // (papers on the outward, -Z face).
    const boards = noticeBoards(campus);
    const parts = [
      new BoxGeometry(0.08, 2, 0.08).translate(-0.8, 1, 0),
      new BoxGeometry(0.08, 2, 0.08).translate(0.8, 1, 0),
      new BoxGeometry(1.7, 1, 0.05).translate(0, 1.5, 0),
    ];
    const boardGeo = mergeGeometries(parts)!;
    parts.forEach((g) => g.dispose());
    const paperGeo = mergeGeometries(
      [
        [-0.5, 1.7],
        [0, 1.65],
        [0.45, 1.72],
        [-0.3, 1.32],
        [0.3, 1.3],
      ].map(([x, y]) =>
        new PlaneGeometry(0.32, 0.4).rotateY(Math.PI).translate(x!, y!, -0.03),
      ),
    )!;
    const boardMat = new MeshStandardMaterial({
      color: '#5a4430',
      roughness: 0.9,
    });
    const paperMat = new MeshStandardMaterial({
      color: '#efe9da',
      roughness: 1,
    });
    tintable.push(boardMat);
    const boardMesh = new InstancedMesh(boardGeo, boardMat, boards.length);
    const paperMesh = new InstancedMesh(paperGeo, paperMat, boards.length);
    boards.forEach((b, i) => {
      dummy.position.set(...b.position);
      dummy.rotation.set(0, b.yaw, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      boardMesh.setMatrixAt(i, dummy.matrix);
      paperMesh.setMatrixAt(i, dummy.matrix);
    });
    boardMesh.name = 'notice-boards';
    root.add(boardMesh, paperMesh);
    disposables.push(boardGeo, paperGeo, boardMat, paperMat);

    // Entrance signs (6 small meshes, text from data).
    const signGeo = new PlaneGeometry(3.2, 0.6);
    disposables.push(signGeo);
    for (const s of entranceSigns(campus)) {
      const map = signTexture(s.text);
      const mat = new MeshStandardMaterial({ map, roughness: 0.6 });
      const mesh = new Mesh(signGeo, mat);
      mesh.name = `sign:${s.buildingId}`;
      mesh.position.set(...s.position);
      // The plane's front (+Z) faces opposite the yaw convention's -Z.
      mesh.rotation.y = s.yaw + Math.PI;
      root.add(mesh);
      disposables.push(map, mat);
    }
    return { root, disposables, tintable };
  }, []);

  useEffect(() => () => built.disposables.forEach((d) => d.dispose()), [built]);
  useEffect(() => {
    // Remember each material's own colour once, then tint or restore.
    for (const m of built.tintable) {
      m.userData.color ??= `#${m.color.getHexString()}`;
      m.color.set(
        confidenceColors ? PLACEHOLDER : (m.userData.color as string),
      );
    }
  }, [confidenceColors, built]);

  return <primitive object={built.root} />;
}
