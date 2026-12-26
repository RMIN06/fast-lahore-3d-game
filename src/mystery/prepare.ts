import * as THREE from 'three';

/**
 * One mesh for every shader the things of the mystery need. A clue is built when the
 * player comes near and freed afterwards; without these its shader would be built at that
 * moment, which stops the picture for up to a second, and be thrown away with it.
 * They are never seen and stay as long as the mystery does. A test compares them with
 * all things in models.ts.
 *
 * @example
 * await askShaders(gl, scene, camera, mysterySamples(), film);
 */
export function mysterySamples(): THREE.Group {
  const map = new THREE.Texture(),
    side = THREE.DoubleSide;
  const plain = (p: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial(p);
  const group = new THREE.Group(),
    shape = new THREE.BufferGeometry();
  for (const material of [
    plain(),
    plain({ side }),
    plain({ map }),
    plain({ map, side }),
    plain({ map, side, flatShading: true }),
    plain({ map, emissiveMap: map }),
    // The tea glass.
    new THREE.MeshPhysicalMaterial({ side, transparent: true, clearcoat: 1 }),
    // The pieces of the photo, the tape and the dust.
    plain({ map, emissiveMap: map, alphaTest: 0.5 }),
    plain({ transparent: true }),
    plain({ map, transparent: true }),
  ])
    group.add(new THREE.Mesh(shape, material));
  // Leaves and crumbs.
  const litter = new THREE.InstancedMesh(shape, plain({ side }), 1);
  litter.setColorAt(0, new THREE.Color());
  litter.castShadow = litter.receiveShadow = true;
  group.add(litter);
  // Lanterns, confetti and paper butterflies.
  const coloured = new THREE.BufferGeometry();
  coloured.setAttribute(
    'color',
    new THREE.Float32BufferAttribute(new Float32Array(9), 3),
  );
  group.add(
    new THREE.InstancedMesh(
      coloured,
      new THREE.MeshBasicMaterial({ side, fog: false, vertexColors: true }),
      1,
    ),
  );
  group.name = 'mystery-samples';
  group.visible = false;
  return group;
}

/** What decides which shader a mesh gets, as far as the mystery makes use of it. */
export function shaderKind(o: THREE.Mesh, m: THREE.Material): string {
  const { map, emissiveMap, flatShading, fog, clearcoat } =
    m as THREE.MeshPhysicalMaterial & { fog: boolean };
  return [
    m.type,
    o instanceof THREE.InstancedMesh,
    Boolean(map),
    Boolean(emissiveMap),
    m.side,
    Boolean(flatShading),
    m.transparent,
    m.vertexColors,
    fog,
    Boolean(clearcoat),
    m.alphaTest > 0,
  ].join();
}
