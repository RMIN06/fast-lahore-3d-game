import * as THREE from 'three';

/**
 * A surface that never changes, drawn once by the graphics card and kept as a
 * picture: colour, with the roughness in alpha. Working out wood grain for
 * every pixel of every frame would cost far more than looking it up.
 */
export class Baked {
  private readonly target: THREE.WebGLRenderTarget;
  private readonly quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private done = false;

  /**
   * @param head Shader functions, `body` sets `vec4 baked` from `vUv` (0..1, v upwards).
   */
  constructor(
    size: number,
    head: string,
    body: string,
    uniforms: Record<string, THREE.IUniform> = {},
  ) {
    this.target = new THREE.WebGLRenderTarget(size, size, {
      colorSpace: THREE.SRGBColorSpace,
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      anisotropy: 8,
    });
    this.quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader:
          'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `varying vec2 vUv;\n${head}\nvoid main() { vec4 baked;\n${body}\ngl_FragColor = baked; }`,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.quad.frustumCulled = false;
  }

  get texture() {
    return this.target.texture;
  }

  private into(renderer: THREE.WebGLRenderer, work: () => void) {
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    work();
    renderer.setRenderTarget(before);
  }

  /** Lets the graphics card prepare the shader without waiting for it. */
  prepare(renderer: THREE.WebGLRenderer) {
    this.into(renderer, () => renderer.compile(this.quad, this.camera));
  }

  /** Draws the picture as soon as the shader is ready; true once it is there. */
  draw(renderer: THREE.WebGLRenderer): boolean {
    if (this.done) return true;
    const { currentProgram } = renderer.properties.get(this.quad.material) as {
      currentProgram?: { isReady(): boolean };
    };
    if (currentProgram && !currentProgram.isReady()) return false;
    this.into(renderer, () => renderer.render(this.quad, this.camera));
    // Needed only this once.
    this.quad.geometry.dispose();
    this.quad.material.dispose();
    return (this.done = true);
  }

  dispose() {
    this.target.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}
