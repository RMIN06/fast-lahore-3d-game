import { afterEach, expect, test, vi } from 'vitest';
import {
  BoxGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  ShaderMaterial,
  Texture,
} from 'three';
import type { Camera, Scene, WebGLRenderer } from 'three';
import {
  askShaders,
  passSamples,
  shaderQueue,
  shaderSamples,
  shadersReady,
  texturesOf,
  upload,
} from './prepare';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test('finds every picture once, in plain and shader materials', () => {
  const [map, normalMap, water] = [new Texture(), new Texture(), new Texture()];
  const brick = new MeshStandardMaterial({ map, normalMap });
  const pool = new ShaderMaterial({ uniforms: { tMap: { value: water } } });
  const inner = new Group().add(new Mesh(undefined, [brick, pool]));
  const root = new Group().add(new Mesh(undefined, brick), inner);
  expect(texturesOf(root)).toEqual(new Set([map, normalMap, water]));
});

test('asks once for every shader: copies and coloured corners need their own', async () => {
  const brick = new MeshStandardMaterial(),
    plain = new BoxGeometry(),
    coloured = new BoxGeometry();
  coloured.setAttribute(
    'color',
    new Float32BufferAttribute(new Float32Array(96), 4),
  );
  const wall = new Mesh(plain, brick),
    copies = new InstancedMesh(plain, brick, 2),
    painted = new Mesh(coloured, brick),
    door = new Mesh(plain, new MeshStandardMaterial());
  const root = new Group().add(wall, new Mesh(plain, brick), copies, painted);
  root.add(new Group().add(door));
  expect(shaderSamples(root)).toEqual([wall, copies, painted, door]);
  const asked: unknown[] = [];
  const gl = {
    getRenderTarget: () => null,
    setRenderTarget: () => undefined,
    compile: (o: Group) => asked.push(...o.children),
  } as unknown as WebGLRenderer;
  await askShaders(gl, {} as Scene, {} as Camera, root, false);
  expect(asked).toEqual([wall, copies, painted, door]);
  expect([wall.parent, door.parent?.parent]).toEqual([root, root]);
});

test('one thing that fails does not stop the shaders of the next, and a film pass chosen late counts', async () => {
  const targets: boolean[] = [];
  let target: unknown = null;
  const gl = {
    getRenderTarget: () => target,
    setRenderTarget: (t: unknown) => (target = t),
    compile: (o: Group) => {
      if (o.children[0]!.name === 'bad') throw new Error('bad shader');
      targets.push(target !== null);
    },
  } as unknown as WebGLRenderer;
  let film = false;
  const scene = { environment: {} } as Scene;
  const ask = shaderQueue(gl, scene, {} as Camera, () => film);
  const thing = (name: string) => {
    const mesh = new Mesh(new BoxGeometry(), new MeshStandardMaterial());
    mesh.name = name;
    return mesh;
  };
  await ask(thing('wall'));
  await expect(ask(thing('bad'))).rejects.toThrow('bad shader');
  film = true;
  await ask(thing('roof'));
  expect(targets).toEqual([false, true]);
});

test('finds the shaders of every film pass', () => {
  const [edge, blurA, blurB] = [1, 2, 3].map(() => new ShaderMaterial());
  const bloom = { strength: 1, edge, blurs: [blurA, blurB], target: null };
  const samples = passSamples([bloom, { material: edge }]).children as Mesh[];
  expect(samples.map((o) => o.material)).toEqual([edge, blurA, blurB, edge]);
});

test('a driver that never reports its shaders cannot hold up the game', async () => {
  vi.useFakeTimers();
  let built = false;
  const gl = {
    info: { programs: [{}, { isReady: () => built }] },
  } as unknown as WebGLRenderer;
  let done = 0;
  const wait = () => void shadersReady(gl).then(() => (done += 1));
  wait();
  await vi.advanceTimersByTimeAsync(5_000);
  expect(done).toBe(0);
  await vi.advanceTimersByTimeAsync(20_000);
  expect(done).toBe(1);
  wait();
  built = true;
  await vi.advanceTimersByTimeAsync(50);
  expect(done).toBe(2);
});

test('a picture is unpacked beside the game, and the texture keeps its small file', async () => {
  class Img {
    src = 'brick.webp';
  }
  const bitmap = { close: vi.fn() };
  const make = vi.fn(async () => bitmap);
  vi.stubGlobal('HTMLImageElement', Img);
  vi.stubGlobal('createImageBitmap', make);
  vi.stubGlobal('fetch', async () => ({ ok: true, blob: async () => 'file' }));
  const texture = new Texture(new Img() as unknown as HTMLImageElement);
  texture.needsUpdate = true;
  const sent: unknown[] = [];
  const known: { __version?: number } = {};
  const gl = {
    properties: { get: () => known },
    initTexture: (t: Texture) => {
      sent.push(t.image);
      known.__version = t.version;
    },
  } as unknown as WebGLRenderer;
  await upload(gl, texture);
  await upload(gl, texture); // already there
  expect(sent).toEqual([bitmap]);
  expect(make).toHaveBeenCalledWith('file', {
    imageOrientation: 'flipY',
    premultiplyAlpha: 'none',
    colorSpaceConversion: 'none',
  });
  expect(bitmap.close).toHaveBeenCalled();
  expect(texture.image).toBeInstanceOf(Img);
});

test('a picture that follows during play never shows up half done', async () => {
  class Img {
    src = 'bumps.webp';
  }
  const bitmap = { close: vi.fn() };
  let unpack = () => {};
  vi.stubGlobal('HTMLImageElement', Img);
  vi.stubGlobal('createImageBitmap', async () => bitmap);
  vi.stubGlobal('fetch', async () => {
    await new Promise<void>((done) => (unpack = done));
    return { ok: true, blob: async () => 'file' };
  });
  const flat = { width: 1, height: 1 },
    texture = new Texture(flat as unknown as HTMLImageElement);
  texture.needsUpdate = true;
  const steps: unknown[] = [];
  texture.addEventListener('dispose', () => steps.push('freed'));
  const known: { __version?: number } = { __version: texture.version };
  const gl = {
    properties: { get: () => known },
    initTexture: (t: Texture) => {
      if (known.__version !== t.version) steps.push(t.image);
      known.__version = t.version;
    },
  } as unknown as WebGLRenderer;
  const picture = new Img() as unknown as HTMLImageElement;
  const done = upload(gl, texture, picture);
  await Promise.resolve();
  // A frame in between: still the flat stand-in, nothing to send, nothing freed.
  gl.initTexture(texture);
  expect([texture.image, steps]).toEqual([flat, []]);
  unpack();
  await done;
  expect(steps).toEqual(['freed', bitmap]);
  expect(bitmap.close).toHaveBeenCalled();
  // For a graphics context restored later.
  expect(texture.image).toBe(picture);
});

test('the driver gets no more shaders at a time than it may have, unless it never answers', async () => {
  vi.useFakeTimers();
  const programs: { isReady: () => boolean; done: boolean }[] = [];
  const gl = {
    info: { programs },
    getRenderTarget: () => null,
    setRenderTarget: () => undefined,
    compile: (o: Group) =>
      o.children.forEach(() => {
        const one = { done: false, isReady: () => one.done };
        programs.push(one);
      }),
  } as unknown as WebGLRenderer;
  const walls = new Group();
  for (let i = 0; i < 15; i += 1)
    walls.add(new Mesh(new BoxGeometry(), new MeshStandardMaterial()));
  let ended = false;
  void askShaders(gl, {} as Scene, {} as Camera, walls, false, () => 4).then(
    () => (ended = true),
  );
  await vi.advanceTimersByTimeAsync(1_000);
  expect(programs).toHaveLength(5);
  programs.slice(0, 2).forEach((p) => (p.done = true));
  await vi.advanceTimersByTimeAsync(100);
  expect(programs).toHaveLength(10);
  await vi.advanceTimersByTimeAsync(25_000);
  expect([programs.length, ended]).toEqual([15, true]);
});
