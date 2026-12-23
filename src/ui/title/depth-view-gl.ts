/**
 * Turns the title picture and its depth picture back into a view with real parallax:
 * near leaves slide over the building when the camera moves, and evening mist drifts
 * between them. One full-screen quad, so it stays cheap on a laptop's own graphics.
 */
const VERTEX = `attribute vec2 p; varying vec2 v; void main(){ v = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAGMENT = `precision highp float;
varying vec2 v;
uniform sampler2D uView, uDepth;
uniform vec2 uCover, uMove, uAim;
uniform float uZoom, uTime;
float hash(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), f.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), f.x), f.y);
}
float depthAt(vec2 uv){ return texture2D(uDepth, uv).r; }
void main(){
  // Nearer things also grow faster when the camera moves in.
  vec2 base = (v - uAim) * uCover / uZoom + uAim;
  vec2 slide = uMove;
  float layer = 1.0, d = 0.0, before = 0.0;
  vec2 uv = base;
  for (int i = 0; i < 14; i++) {
    layer = 1.0 - float(i) / 13.0;
    uv = base + slide * (0.42 - layer);
    d = depthAt(uv);
    if (d >= layer) break;
    before = d - layer;
  }
  // Settle between the last two steps so edges do not show the steps.
  float over = d - layer;
  float t = clamp(over / max(over - before, 1e-4), 0.0, 1.0);
  uv = base + slide * (0.42 - (layer + t / 13.0));
  uv = clamp(uv, 0.001, 0.999);
  d = depthAt(uv);
  vec3 c = texture2D(uView, uv).rgb;
  float away = 1.0 - d;
  float low = smoothstep(0.62, 0.2, uv.y);
  float wisps = noise(uv * vec2(3.2, 7.0) + vec2(uTime * 0.022, 0.0)) * 0.65
    + noise(uv * vec2(8.0, 16.0) - vec2(uTime * 0.03, uTime * 0.006)) * 0.35;
  float mist = smoothstep(0.3, 0.72, wisps) * low * smoothstep(0.12, 0.5, away) * step(0.02, d);
  c = mix(c, vec3(0.80, 0.62, 0.70), mist * 0.3);
  gl_FragColor = vec4(c, 1.0);
}`;

export interface DepthView {
  /** Size of the drawing in pixels. */
  resize: (width: number, height: number) => void;
  draw: (state: {
    x: number;
    y: number;
    zoom: number;
    aim: readonly [number, number];
    time: number;
  }) => void;
  dispose: () => void;
}

const load = (src: string) =>
  new Promise<HTMLImageElement>((done, failed) => {
    const image = new Image();
    image.onload = () => done(image);
    image.onerror = () => failed(new Error(`Could not load ${src}`));
    image.src = src;
  });

/** Undefined when the browser has no WebGL: the still picture stays on screen. */
export async function createDepthView(
  canvas: HTMLCanvasElement,
  view: string,
  depth: string,
): Promise<DepthView | undefined> {
  const images = await Promise.all([load(view), load(depth)]);
  const gl = canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: 'low-power',
  });
  if (!gl) return undefined;
  const program = gl.createProgram()!;
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return undefined;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  const corner = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  images.forEach((image, unit) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    for (const [key, value] of [
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
    ] as const)
      gl.texParameteri(gl.TEXTURE_2D, key, value);
  });
  const at = (name: string) => gl.getUniformLocation(program, name);
  gl.uniform1i(at('uView'), 0);
  gl.uniform1i(at('uDepth'), 1);
  const cover = at('uCover'),
    move = at('uMove'),
    aim = at('uAim'),
    zoom = at('uZoom'),
    time = at('uTime');
  const ratio = images[0].width / images[0].height;
  return {
    resize(width, height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
      // Like object-fit: cover.
      const wide = width / height / ratio;
      gl.uniform2f(cover, Math.min(1, wide), Math.min(1, 1 / wide));
    },
    draw(s) {
      gl.uniform2f(move, s.x, s.y);
      gl.uniform2f(aim, s.aim[0], s.aim[1]);
      gl.uniform1f(zoom, s.zoom);
      gl.uniform1f(time, s.time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
