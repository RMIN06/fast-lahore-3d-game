import * as THREE from 'three';

/**
 * Light for a table top, made for close-up views: one lamp from the side with
 * soft shadows that are sharp where a piece touches the board and wider further
 * out, and shading from above around and between the pieces.
 *
 * The scene's own sun shadow covers 110 m, far too coarse for a chess piece, and
 * adding a real lamp would rebuild every material on campus. So the lamp lives
 * inside the table's materials (`TableLight.apply`). Light on the flat surfaces
 * (table and board) is worked out into one small picture, and only while
 * something on the table moves; pieces look up the lamp's own depth picture.
 *
 * Everything here is in the table's frame: metres, y up, z towards the player.
 */

/** Half width of the lit square, and depth range, in metres. */
const REACH = 0.42,
  DEPTH = 0.7;
/** Lamp colour (linear), at this camera exposure. */
const LAMP = [4.7, 4.22, 3.52] as const,
  EXPOSURE = 0.95;

const FULLSCREEN =
  'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** Depth of the pieces, blurred as exp(depth) and its square so that light does not leak. */
const SOFTEN = /* glsl */ `
  uniform sampler2D uMap; uniform vec2 uStep; uniform float uSharpen; uniform bool uFirst; varying vec2 vUv;
  void main() {
    vec2 s = vec2(0.0); float w = 0.0;
    for (int i = -4; i <= 4; i++) {
      float g = exp(-float(i * i) / 7.0);
      vec2 m = texture2D(uMap, vUv + uStep * float(i)).rg;
      if (uFirst) { m.r = exp(uSharpen * m.r); m.g = m.r * m.r; }
      s += m * g; w += g;
    }
    gl_FragColor = vec4(s / w, 0.0, 1.0);
  }`;

/** Light on the flat surfaces: red = lamp, green = room light from above. */
const FLAT = /* glsl */ `
  uniform sampler2D uKeyMap, uTopMap;
  uniform mat4 uKeyMatrix, uTopMatrix;
  uniform vec4 uBoard; // middle x, z, half width, height
  uniform float uMat;
  varying vec2 vUv;
  const float TURN = 2.39996323;
  float blocker(vec3 p) {
    vec3 k = (uKeyMatrix * vec4(p, 1.0)).xyz;
    return (k.z - texture2D(uKeyMap, k.xy).r) * ${DEPTH.toFixed(3)};
  }
  float heightAt(vec2 xz) {
    vec3 k = (uTopMatrix * vec4(xz.x, 0.0, xz.y, 1.0)).xyz;
    return (k.z - texture2D(uTopMap, k.xy).r) * ${DEPTH.toFixed(3)};
  }
  void main() {
    vec2 xz = (vUv - 0.5) * ${(2 * REACH).toFixed(3)};
    vec2 off = abs(xz - uBoard.xy);
    vec3 p = vec3(xz.x, max(off.x, off.y) < uBoard.z ? uBoard.w : uMat, xz.y);
    float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
    // How far away is what stands between here and the lamp?
    float sum = 0.0, n = 0.0;
    for (int i = 0; i < 14; i++) {
      float r = sqrt((float(i) + 0.5) / 14.0) * 0.017, a = float(i) * TURN + spin;
      float d = blocker(p + vec3(cos(a) * r, 0.0, sin(a) * r));
      if (d > 0.0012) { sum += d; n += 1.0; }
    }
    float lamp = 1.0;
    if (n > 0.0) {
      float size = clamp(sum / n * 0.17, 0.0009, 0.017);
      lamp = 0.0;
      for (int i = 0; i < 26; i++) {
        float r = sqrt((float(i) + 0.5) / 26.0) * size, a = float(i) * TURN + spin;
        lamp += 1.0 - smoothstep(0.0008, 0.0016, blocker(p + vec3(cos(a) * r, 0.0, sin(a) * r)));
      }
      lamp /= 26.0;
    }
    // Light from the whole ceiling: how high do things stand around this point?
    float shut = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = (float(i) + 0.5) * 0.78539816 + spin, top = 0.0;
      vec2 dir = vec2(cos(a), sin(a));
      for (int j = 0; j < 4; j++) {
        float r = 0.0016 + 0.0042 * float(j * j) + 0.003 * float(j);
        float h = max(0.0, heightAt(xz + dir * r) - p.y - 0.0004);
        top = max(top, h * h / (h * h + r * r) * (1.0 - float(j) * 0.12));
      }
      shut += top;
    }
    gl_FragColor = vec4(lamp, 1.0 - shut / 8.0, 0.0, 1.0);
  }`;

/** Takes the grain out of the flat picture. */
const SMOOTH = /* glsl */ `
  uniform sampler2D uMap; uniform vec2 uStep; varying vec2 vUv;
  void main() {
    vec4 s = vec4(0.0); float w = 0.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
      float g = (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0);
      s += texture2D(uMap, vUv + uStep * vec2(x, y)) * g; w += g;
    }
    gl_FragColor = s / w;
  }`;

const LIGHT_GLSL = /* glsl */ `
  uniform sampler2D uKeySoft, uFlat;
  uniform mat4 uKeyMatrix;
  uniform vec3 uKeyDir, uKeyColor;
  uniform float uSharpen;
  varying vec3 vTable;
  /** Lamp on a piece (sides of the board too). */
  float tLamp(vec3 n) {
    vec3 p = (uKeyMatrix * vec4(vTable + n * 0.0016, 1.0)).xyz;
    vec2 m = texture2D(uKeySoft, p.xy).rg;
    float e = exp(uSharpen * p.z), k = e - m.x;
    if (k <= 0.0) return 1.0;
    float s = 0.0018 * uSharpen * e, v = max(m.y - m.x * m.x, s * s);
    return smoothstep(0.1, 0.96, v / (v + k * k));
  }
  vec2 tFlat() { return texture2D(uFlat, vTable.xz / ${(2 * REACH).toFixed(3)} + 0.5).rg; }`;

/** Depth of the things on the table, seen from one side. */
class DepthView {
  readonly camera = new THREE.OrthographicCamera(
    -REACH,
    REACH,
    REACH,
    -REACH,
    0,
    DEPTH,
  );
  readonly target: THREE.WebGLRenderTarget;
  /** From the table's frame to the picture: x, y and depth, all 0..1. */
  readonly matrix = new THREE.Matrix4();

  constructor(
    readonly toLight: THREE.Vector3,
    size: number,
    type: THREE.TextureDataType,
  ) {
    this.target = picture(size, type, true);
    const c = this.camera;
    c.position.copy(toLight).multiplyScalar(DEPTH / 2);
    c.up.set(0, 0, 1);
    c.lookAt(0, 0, 0);
    c.updateMatrixWorld();
    c.updateProjectionMatrix();
    this.matrix
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(c.projectionMatrix)
      .multiply(c.matrixWorldInverse);
  }
}

const picture = (
  size: number,
  type: THREE.TextureDataType,
  depthBuffer: boolean,
  format: THREE.PixelFormat = THREE.RGFormat,
) =>
  new THREE.WebGLRenderTarget(size, size, {
    type,
    format,
    magFilter: THREE.LinearFilter,
    minFilter: THREE.LinearFilter,
    depthBuffer,
  });

/** The board on the mat, for the light on flat surfaces (metres, table frame). */
export interface FlatShape {
  x: number;
  z: number;
  half: number;
  /** Height of its surface, and of the mat's. */
  height: number;
  mat: number;
}

export class TableLight {
  /** Matrices and pictures shared by all table materials. */
  private readonly uniforms;
  private readonly key: DepthView;
  private readonly top: DepthView;
  private readonly soft: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly flat: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly depth: THREE.ShaderMaterial;
  private readonly soften: THREE.ShaderMaterial;
  private readonly flatten: THREE.ShaderMaterial;
  private readonly smooth: THREE.ShaderMaterial;
  private readonly quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly screen = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private dirty = true;
  private readonly materials: {
    material: THREE.MeshStandardMaterial;
    reflect: number;
  }[] = [];
  /** Reflections of a lamp-lit room. */
  private readonly room?: THREE.WebGLRenderTarget;

  /**
   * @param renderer Leave out where nothing is drawn (unit tests).
   * @param toLight Direction to the lamp.
   */
  constructor(
    private readonly renderer: THREE.WebGLRenderer | undefined,
    shape: FlatShape,
    toLight = new THREE.Vector3(-0.6, 0.77, 0.1).normalize(),
  ) {
    // Exact numbers where the graphics card can blend them, else coarser ones.
    const fine = Boolean(renderer?.extensions.has('OES_texture_float_linear'));
    const type = fine ? THREE.FloatType : THREE.HalfFloatType;
    this.key = new DepthView(toLight, 1024, type);
    this.top = new DepthView(new THREE.Vector3(0, 1, 0), 512, type);
    this.soft = [picture(512, type, false), picture(512, type, false)];
    const byte = THREE.UnsignedByteType;
    this.flat = [
      picture(768, byte, false, THREE.RGBAFormat),
      picture(768, byte, false, THREE.RGBAFormat),
    ];
    this.uniforms = {
      uKeySoft: { value: this.soft[0].texture },
      uFlat: { value: this.flat[0].texture },
      uKeyMatrix: { value: this.key.matrix },
      uKeyDir: { value: new THREE.Vector3(0, 1, 0) },
      uKeyColor: { value: new THREE.Color() },
      uSharpen: { value: fine ? 40 : 5 },
      uToTable: { value: new THREE.Matrix4() },
    };
    this.depth = new THREE.ShaderMaterial({
      vertexShader: `varying float vD;
        void main() {
          vec4 p = vec4(position, 1.0);
          #ifdef USE_INSTANCING
            p = instanceMatrix * p;
          #endif
          gl_Position = projectionMatrix * modelViewMatrix * p; vD = gl_Position.z * 0.5 + 0.5; }`,
      fragmentShader:
        'varying float vD; void main() { gl_FragColor = vec4(vD, 0.0, 0.0, 1.0); }',
    });
    const pass = (
      fragmentShader: string,
      uniforms: Record<string, THREE.IUniform>,
    ) =>
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: FULLSCREEN,
        fragmentShader,
        depthTest: false,
        depthWrite: false,
      });
    const from = () => ({
      uMap: { value: null },
      uStep: { value: new THREE.Vector2() },
    });
    this.soften = pass(SOFTEN, {
      ...from(),
      uSharpen: this.uniforms.uSharpen,
      uFirst: { value: true },
    });
    this.smooth = pass(SMOOTH, from());
    this.flatten = pass(FLAT, {
      uKeyMap: { value: this.key.target.texture },
      uTopMap: { value: this.top.target.texture },
      uKeyMatrix: { value: this.key.matrix },
      uTopMatrix: { value: this.top.matrix },
      uBoard: {
        value: new THREE.Vector4(shape.x, shape.z, shape.half, shape.height),
      },
      uMat: { value: shape.mat },
    });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.soften);
    this.quad.frustumCulled = false;
    if (renderer) this.room = lampRoom(renderer);
  }

  /**
   * Gives a material the lamp, its shadows and the room's reflections. Call before first use.
   * Colour code may set `tShade` (own grooves, 0..1).
   * @param flat The surface is the table or the board.
   */
  apply<M extends THREE.MeshStandardMaterial>(
    material: M,
    key: string,
    flat: boolean,
    more?: (s: THREE.WebGLProgramParametersWithUniforms) => void,
  ): M {
    const base = THREE.Material.prototype.onBeforeCompile;
    material.envMap = this.room?.texture ?? null;
    this.materials.push({ material, reflect: material.envMapIntensity });
    material.onBeforeCompile = (s, renderer) => {
      base.call(material, s, renderer); // sun and haze of the campus
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vTable; uniform mat4 uToTable;',
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
          { vec4 tw = vec4(transformed, 1.0);
            #ifdef USE_INSTANCING
              tw = instanceMatrix * tw;
            #endif
            vTable = (uToTable * (modelMatrix * tw)).xyz; }`,
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\n${LIGHT_GLSL}`)
        .replace('void main() {', 'void main() {\nfloat tShade = 1.0;')
        .replace(
          '#include <lights_fragment_begin>',
          `#include <lights_fragment_begin>
          // Only the table's own lamp counts, so a game looks the same at any hour.
          reflectedLight.directDiffuse = vec3(0.0); reflectedLight.directSpecular = vec3(0.0);
          irradiance = vec3(0.0);
          #ifdef USE_CLEARCOAT
            clearcoatSpecularDirect = vec3(0.0);
          #endif
          vec3 tN = inverseTransformDirection(normal, viewMatrix);
          vec2 tOn = tFlat();
          ${
            flat
              ? 'if (tN.y < 0.6) tOn = vec2(tLamp(tN), 0.7);'
              : 'tOn = vec2(tLamp(tN), mix(0.45 + 0.55 * tOn.g, 1.0, max(smoothstep(0.02, 0.075, vTable.y), 0.9 * smoothstep(0.3, 0.9, tN.y))));'
          }
          { IncidentLight tl; tl.visible = true;
            tl.direction = normalize((viewMatrix * vec4(uKeyDir, 0.0)).xyz);
            // A pool of light: brightest over the game, falling off to the rim.
            tl.color = uKeyColor * tOn.r * mix(1.04, 0.7, smoothstep(0.2, 0.85, length(vTable.xz)));
            RE_Direct(tl, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight); }`,
        )
        .replace(
          '#include <aomap_fragment>',
          `#include <aomap_fragment>
          { float ta = tOn.g * tOn.g * tShade;
            reflectedLight.indirectDiffuse *= ta * 0.5; // the rest of the room is dimmer than the lamp
            reflectedLight.indirectSpecular *= mix(ta, 1.0, 0.2);
            #ifdef USE_CLEARCOAT
              clearcoatSpecularIndirect *= mix(ta, 1.0, 0.3);
            #endif
          }`,
        );
      more?.(s);
    };
    material.customProgramCacheKey = () => `table-${key}`;
    return material;
  }

  /** Something on the table moved: work out the shadows again. */
  touch() {
    this.dirty = true;
  }

  /** Call every frame; draws only after `touch`. */
  update(root: THREE.Object3D, casters: readonly THREE.Mesh[]) {
    const { renderer } = this;
    if (!renderer) return;
    // The camera exposure follows the time of day outside; indoors that is undone.
    const steady = EXPOSURE / renderer.toneMappingExposure;
    this.uniforms.uKeyColor.value.setRGB(...LAMP).multiplyScalar(steady);
    for (const m of this.materials)
      m.material.envMapIntensity = m.reflect * steady;
    if (!this.dirty) return;
    this.dirty = false;
    root.updateWorldMatrix(true, true);
    this.uniforms.uKeyDir.value
      .copy(this.key.toLight)
      .transformDirection(root.matrixWorld);
    this.uniforms.uToTable.value.copy(root.matrixWorld).invert();

    const target = renderer.getRenderTarget(),
      color = renderer.getClearColor(new THREE.Color()),
      alpha = renderer.getClearAlpha(),
      { autoClear } = renderer,
      shadows = renderer.shadowMap.enabled;
    // Count these small passes with the frame before instead of hiding it.
    const { autoReset } = renderer.info;
    renderer.info.autoReset = false;
    const drawn = casters.map((m) => m.material);
    casters.forEach((m) => (m.material = this.depth));
    renderer.setClearColor(0xffffff, 1);
    renderer.autoClear = false;
    renderer.shadowMap.enabled = false;
    for (const view of [this.key, this.top]) {
      // The cameras stand in the table's frame.
      view.camera.matrixAutoUpdate = false;
      view.camera.matrixWorldAutoUpdate = false;
      view.camera.matrixWorld.multiplyMatrices(
        root.matrixWorld,
        view.camera.matrix,
      );
      view.camera.matrixWorldInverse.copy(view.camera.matrixWorld).invert();
      renderer.setRenderTarget(view.target);
      renderer.clear();
      for (const m of casters) if (m.visible) renderer.render(m, view.camera);
    }
    casters.forEach((m, i) => (m.material = drawn[i]!));
    const [a, b] = this.soft;
    this.pass(this.soften, this.key.target, b, 1 / 512, 0, true);
    this.pass(this.soften, b, a, 0, 1 / 512, false);
    this.pass(this.flatten, undefined, this.flat[1]);
    this.pass(this.smooth, this.flat[1], this.flat[0], 1 / 768, 1 / 768);
    renderer.shadowMap.enabled = shadows;
    renderer.autoClear = autoClear;
    renderer.setClearColor(color, alpha);
    renderer.setRenderTarget(target);
    renderer.info.autoReset = autoReset;
  }

  private pass(
    m: THREE.ShaderMaterial,
    from: THREE.WebGLRenderTarget | undefined,
    to: THREE.WebGLRenderTarget,
    x = 0,
    y = 0,
    first?: boolean,
  ) {
    if (from) {
      m.uniforms.uMap!.value = from.texture;
      (m.uniforms.uStep!.value as THREE.Vector2).set(x, y);
    }
    if (first !== undefined) m.uniforms.uFirst!.value = first;
    this.quad.material = m;
    this.renderer!.setRenderTarget(to);
    this.renderer!.render(this.quad, this.screen);
  }

  dispose() {
    for (const t of [
      this.key.target,
      this.top.target,
      ...this.soft,
      ...this.flat,
      this.room,
    ])
      t?.dispose();
    for (const m of [this.depth, this.soften, this.flatten, this.smooth])
      m.dispose();
    this.quad.geometry.dispose();
  }
}

/** Reflections: a warm room with ceiling panels and a bright window front (own work). */
function lampRoom(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const scene = new THREE.Scene();
  const box = new THREE.BoxGeometry(1, 1, 1),
    plane = new THREE.PlaneGeometry(1, 1);
  const made: THREE.Material[] = [];
  const glow = (
    r: number,
    g: number,
    b: number,
    side: THREE.Side = THREE.DoubleSide,
  ) => {
    const m = new THREE.MeshBasicMaterial({ side });
    m.color.setRGB(r, g, b);
    made.push(m);
    return m;
  };
  const shell = new THREE.Mesh(box, [
    glow(0.42, 0.38, 0.32, THREE.BackSide),
    glow(0.42, 0.38, 0.32, THREE.BackSide),
    glow(0.5, 0.48, 0.44, THREE.BackSide),
    glow(0.16, 0.13, 0.1, THREE.BackSide),
    glow(0.36, 0.33, 0.29, THREE.BackSide),
    glow(0.4, 0.37, 0.32, THREE.BackSide),
  ]);
  shell.scale.set(9, 2.6, 7);
  shell.position.y = 0.6;
  scene.add(shell);
  const panel = glow(9, 8.6, 7.8);
  for (const x of [-2.6, 0, 2.6])
    for (const z of [-2, 0.6]) {
      const m = new THREE.Mesh(plane, panel);
      m.rotation.x = Math.PI / 2;
      m.scale.set(1.15, 0.34, 1);
      m.position.set(x, 1.86, z);
      scene.add(m);
    }
  // Windows with bars, on the far side and to the left.
  const day = glow(3.4, 3.9, 4.6);
  for (const [x, z, turn] of [
    [-2.7, -3.45, 0],
    [-0.4, -3.45, 0],
    [1.9, -3.45, 0],
    [-4.45, -1.4, 1],
    [-4.45, 1, 1],
  ] as const)
    for (const [i, j] of [
      [-1, 0],
      [1, 0],
      [-1, 1],
      [1, 1],
    ] as const) {
      const m = new THREE.Mesh(plane, day);
      m.scale.set(0.72, 0.62, 1);
      m.rotation.y = turn ? Math.PI / 2 : 0;
      m.position.set(
        turn ? x : x + i * 0.38,
        0.55 + j * 0.68,
        turn ? z + i * 0.38 : z,
      );
      scene.add(m);
    }
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(scene, 0.012, 0.05, 30);
  generator.dispose();
  box.dispose();
  plane.dispose();
  made.forEach((m) => m.dispose());
  return target;
}
