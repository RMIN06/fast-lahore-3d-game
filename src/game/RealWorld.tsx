import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  DepthTexture,
  DirectionalLight,
  HalfFloatType,
  Mesh,
  UnsignedIntType,
  Vector2,
  WebGLRenderTarget,
} from 'three';
import type {
  Camera,
  Object3D,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { rollCallOn } from '../opening/store';
import { curtainOpen } from '../state/curtain';
import { useAppStore } from '../state/app-store';
import { rainLook, wetHaze } from '../state/rain-look';
import { useSceneStore } from '../state/scene-store';
import { useWorldStore } from '../state/world-store';
import { presetOf } from '../systems/presets';
import { skyAt } from '../systems/sky';
import { beside } from '../systems/soon';
import { useClockStore } from '../state/clock-store';
import { film as filmPass } from '../state/film';
import { powerAt, pretend, skyMinutes } from '../state/pretend';
import { air } from '../realism/atmosphere';
import { CampusCull, piecing } from '../realism/cull/campus-cull';
import { StillShadows } from '../realism/cull/still-shadows';
import { findWalls } from '../realism/cull/walls';
import type { Wall } from '../realism/cull/skyline';
import { onlyValidColours } from '../realism/glow';
import { LensPass } from '../realism/lens-pass';
import { nearestLamps, OUTDOORS } from '../realism/lamps';
import { time } from '../realism/materials';
import {
  nearestPortals,
  portalsOf,
  withDoorLights,
} from '../realism/wall-wash';
import { coloursReady, loadDetails } from '../realism/pictures';
import { heldSample } from '../realism/held';
import { personSample } from '../realism/people';
import {
  askAlone,
  BESIDE,
  passSamples,
  shaderQueue,
  shadersReady,
  uploadPictures,
} from '../realism/prepare';
import { loadWorld, PARTS, swingGate } from '../realism/world';
import type { World } from '../realism/world';
import { loadFurniture } from '../realism/furniture';
import { worldSample } from '../realism/world-shaders';
import { roomSamples } from '../realism/rooms-materials';
import {
  openShell,
  passagesOf,
  prepareShell,
  shellSample,
} from '../realism/shell';
import type { Shape } from '../realism/shell';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';
import { secondsLeft, startAt } from '../world/downloads';
import { GAME_FILES } from '../world/packed';
import { partsAtStart } from '../world/start-files';
import { onNewGame, startPlaces } from '../state/start-places';

// The realistic campus built in Blender (docs/REALISM.md), in the game.

const PORTALS = portalsOf(loadedCampus.campus);

let shapes: Map<string, Shape> | undefined;
const blockShapes = (): Map<string, Shape> =>
  (shapes ??= new Map(
    interiorLayouts(loadedCampus.campus).map((layout, _, layouts) => [
      layout.buildingId,
      {
        layout,
        outline: loadedCampus.campus.buildings.find(
          (b) => b.id === layout.buildingId,
        )!.footprint!,
        passages: passagesOf(layouts, layout.buildingId),
      },
    ]),
  ));

/** Opens the shell of one block, if it is there; the result closes it again. */
function openBlock(world: World | undefined, id: string | undefined) {
  const block = id && world?.parts.get(`block-${id}`)?.group,
    shape = id && blockShapes().get(id);
  return block && shape ? openShell(block, shape) : undefined;
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

const restOf = () => (curtainOpen() ? 50 : 0);

/** The walls of each block that hide what is behind them; found once in a visit. */
const wallsFound = new Map<string, readonly Wall[]>();
/** Longest piece of work beside play (ms). */
const LONGEST = 5;

/** Cuts a block into pieces and finds its walls, a little at a time. */
async function prepareCull(
  cull: CampusCull,
  id: string,
  block: Object3D,
  model: Object3D,
  { layout, outline }: Shape,
  live: () => boolean,
): Promise<void> {
  const rest = () => wait(live() ? 30 : 0);
  const meshes: Mesh[] = [];
  model.traverse((o) => {
    if (o instanceof Mesh) meshes.push(o as Mesh);
  });
  for (const mesh of meshes) {
    if (!live()) return;
    const outside = mesh.geometry.userData.outside as number | undefined;
    await beside(piecing(mesh, outside ? [outside] : []), curtainOpen());
    await rest();
  }
  cull.add(model, [block, model], id);
  let walls = wallsFound.get(id);
  if (!walls) {
    const work = findWalls(
      id,
      outline,
      layout.doors.map((d) => d.position),
      model,
    );
    let began = performance.now();
    for (;;) {
      const { done, value } = work.next();
      if (done) {
        wallsFound.set(id, (walls = value));
        break;
      }
      if (performance.now() - began < LONGEST) continue;
      await rest();
      if (!live()) return;
      began = performance.now();
    }
  }
  cull.wall(id, outline, walls);
}

const files = Object.keys(GAME_FILES);
const FINER = files.filter((f) => /^world\/tex\/[^/]+$/.test(f)),
  FARTHER = files.filter((f) => /^world\/(block-.|cat)\.glb$/.test(f));

/** On a quick line, and on a second visit, a short wait saves the player every later change. */
const soonHere = (some: readonly string[]) => secondsLeft(some) < 3;

/** What needs no download to have its shaders built. */
interface Samples {
  rooms: Object3D;
  person: Object3D;
}

/** Everything the player can meet is on the graphics chip before play starts. */
async function ready(
  gl: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  world: World,
  ask: (root: Object3D) => Promise<void>,
  filmOn: () => boolean,
  { rooms, person }: Samples,
): Promise<void> {
  const film = filmOn(),
    rain = rainLook.ready;
  const shaders = async () => {
    await ask(world.group);
    await ask(rooms);
    await ask(person);
    // Furniture and doors join the scene by themselves (Fixtures).
    await loadFurniture().catch(() => undefined);
    await ask(scene);
  };
  const pictures = async () => {
    await Promise.race([coloursReady(), wait(20_000)]);
    await uploadPictures(gl, world.group);
    // Finer pictures that are here already, or will be in a moment; the others follow during play.
    const { kept } = loadDetails(gl, restOf);
    await Promise.race([kept, wait(soonHere(FINER) ? 2500 : 0)]);
  };
  await Promise.all([shaders(), pictures()]);
  // What came later, and pictures that only the shaders know.
  for (const root of [world.group, rooms, scene])
    await uploadPictures(gl, root);
  await world.plants
    .picture?.(gl, (samples) => {
      askAlone(gl, camera, samples);
      return shadersReady(gl);
    })
    .catch(() => undefined); // drawn in the first frame then, if at all
  await shadersReady(gl);
  if (filmOn() === film && rainLook.ready === rain) return;
  // A better picture was chosen on the title page meanwhile, or rain was in the news.
  for (const root of [world.group, rooms, scene]) await ask(root);
  await shadersReady(gl);
}

/** A film pass that was on for less than this was only a try. */
const FILM_TRY_MS = 60_000;

export function RealWorld({ visible }: { visible: boolean }) {
  const { gl, scene, camera } = useThree();
  const settings = useAppStore((s) => s.settings);
  const step = useSceneStore((s) => s.step);
  const joined = useSceneStore((s) => s.joined);
  const inside = useWorldStore((s) => s.location.buildingId);
  const throughTo = useWorldStore((s) => s.throughTo);
  const [world, setWorld] = useState<World>();
  const [failure, setFailure] = useState<unknown>();
  if (failure) throw failure; // shown by GameErrorBoundary
  const quality = presetOf(settings);
  // Once on, the film pass stays for this visit (without its glow): taking it
  // away would need yet another version of every shader. Only a short try by
  // Automatic is taken back: the versions from before it are still there, and the
  // pass alone would make every lower step slower.
  const [film, setFilm] = useState(quality.post);
  if (quality.post && !film) setFilm(true);
  const tried = useRef(quality.post ? -Infinity : Infinity);
  useEffect(() => {
    if (quality.post) {
      if (tried.current === Infinity) tried.current = performance.now();
    } else if (performance.now() - tried.current < FILM_TRY_MS) {
      setFilm(false);
      tried.current = Infinity;
    }
  }, [quality.post]);
  const filmed = useRef(false);
  useEffect(() => {
    filmed.current = film;
    filmPass.on = film;
  }, [film]);
  const timer = useMemo(() => ({ lamps: 0 }), []);

  useEffect(() => {
    let live = true;
    const filmOn = () => filmed.current;
    let unpacked = false;
    const ask = shaderQueue(gl, scene, camera, filmOn, () =>
      // All of the processor once nothing else is left to do.
      unpacked && useAppStore.getState().screen === 'game' && !rollCallOn()
        ? Infinity
        : BESIDE,
    );
    const aniso = Math.min(8, gl.capabilities.getMaxAnisotropy());
    // The driver builds the shaders of rooms, people and walls while the campus is on its way.
    const samples = { rooms: roomSamples(aniso), person: personSample() };
    samples.rooms.add(shellSample(), heldSample());
    for (const sample of [...Object.values(samples), worldSample(aniso), scene])
      void ask(sample).catch(() => undefined);
    // Pictures of what has come go to the graphics chip while the rest is on its way.
    let sent: Promise<unknown> = Promise.resolve();
    const send = (root: Object3D) =>
      (sent = sent
        .then(coloursReady)
        .then(() => (live ? uploadPictures(gl, root) : undefined))
        .catch(() => undefined));
    let tellPrepared!: () => void;
    const prepared = new Promise<void>((done) => (tellPrepared = done));
    const prepare = async (root: Object3D) => {
      await ask(root);
      await send(root);
      await shadersReady(gl);
      // `ready` waits a moment for the finer pictures of what stands near; they are its own.
      void prepared.then(() => loadDetails(gl, restOf));
    };
    const places = startPlaces();
    startAt(places);
    // Until "Start" any department may be the first place; then only what stands near that
    // one is waited for in full.
    let stopListening: (() => void) | undefined;
    const notNear = new Promise<ReadonlySet<string>>((tell) => {
      if (useAppStore.getState().screen === 'game') return;
      stopListening = onNewGame((place) => {
        startAt([place]);
        const near = partsAtStart([place]);
        tell(new Set(PARTS.filter((part) => !near.has(part))));
      });
    });
    useSceneStore.setState({ worldReady: false, loaded: 0 });
    void loadWorld(
      {
        ...presetOf(useAppStore.getState().settings),
        aniso,
      },
      undefined,
      (loaded, total, part) => {
        if (!live) return;
        useSceneStore.setState({ loaded, total });
        if (!part) return;
        void ask(part.group).catch(() => undefined);
        void send(part.group);
      },
      partsAtStart(places),
      (part) =>
        new Promise((enough) => {
          void notNear.then((far) => far.has(part) && enough(undefined));
        }),
      (thing) => void ask(thing).catch(() => undefined),
    )
      .then(async (w) => {
        unpacked = true;
        // Blocks further off may join while the rest is prepared.
        const farther = w
          .rest(prepare)
          .then(() =>
            useSceneStore.setState((s) => ({ joined: s.joined + 1 })),
          );
        const since = performance.now();
        // Not fatal: without it things are only prepared when first seen.
        if (live)
          await ready(gl, scene, camera, w, ask, filmOn, samples).catch(
            (error) => console.warn('Campus not prepared', error),
          );
        tellPrepared();
        if (!live) return w.dispose();
        const longer = 2000 - (performance.now() - since);
        await Promise.race([
          farther,
          wait(soonHere(FARTHER) ? Math.max(0, longer) : 0),
        ]);
        if (!live) return w.dispose();
        camera.layers.enable(1); // grass, which the pool mirror leaves out
        setWorld(w);
        useSceneStore.setState({ worldReady: true });
      })
      .catch((error: unknown) => {
        if (!live) return;
        useSceneStore.setState({ worldReady: true }); // uncover the message
        setFailure(error);
      });
    return () => {
      live = false;
      stopListening?.();
    };
  }, [gl, scene, camera]);
  useEffect(() => () => world?.dispose(), [world]);

  // The first rain of a dry visit: its shaders are built beside the game, two at a time.
  useEffect(() => {
    if (!world || rainLook.ready) return;
    let live = true;
    const ask = shaderQueue(
      gl,
      scene,
      camera,
      () => filmed.current,
      () => 2,
      wetHaze,
    );
    void (async () => {
      while (live && !rainLook.wanted) await wait(500);
      if (!live) return;
      const before = new Set(gl.info.programs);
      await ask(scene).catch(() => undefined);
      // It gives up after 20 s; a slow driver gets longer here, nobody waits for it.
      for (let i = 0; i < 6; i += 1) await shadersReady(gl);
      // What three.js reads from a shader at its first use, one in each picture: all of them
      // in the picture of the change were a stop of more than a second.
      for (const program of [...(gl.info.programs ?? [])]) {
        if (before.has(program)) continue;
        const p = program as unknown as Record<
          'getUniforms' | 'getAttributes',
          () => unknown
        >;
        p.getUniforms();
        p.getAttributes();
        await wait(16);
      }
      if (live) rainLook.ready = true;
    })();
    return () => {
      live = false;
    };
  }, [gl, scene, camera, world]);

  // Shadows of what stands still are kept from picture to picture.
  const still = useRef<StillShadows>(undefined);
  useEffect(() => {
    const sun = scene.children.find(
      (o): o is DirectionalLight => o instanceof DirectionalLight,
    );
    if (!world || !sun) return;
    const shadows = new StillShadows(gl, sun, world.group, world.moves, camera);
    still.current = shadows;
    return () => {
      still.current = undefined;
      shadows.dispose();
    };
  }, [gl, scene, camera, world]);

  // `step` changes what presetOf returns in Automatic.
  useEffect(() => world?.apply(quality), [world, quality, step]);

  // What the player cannot see is not drawn.
  const [cull, setCull] = useState<CampusCull>();
  useEffect(() => {
    if (!world) return;
    const open: (string | undefined)[] = [];
    const made = new CampusCull(gl, scene, camera, [world.vehicles], () => {
      const { location, throughTo } = useWorldStore.getState();
      open[0] = location.buildingId;
      open[1] = throughTo;
      return open;
    });
    for (const { group, lod } of world.parts.values())
      if (!lod) made.add(group);
    made.add(world.joined);
    world.vehicles.chosen = true;
    setCull(made);
    world.group.userData.cull = made; // for measuring from outside
    return () => {
      world.vehicles.chosen = false;
      made.dispose();
      setCull(undefined);
    };
  }, [gl, scene, camera, world]);

  // Inside a block its walls and roof turn invisible but keep the sun out.
  useEffect(() => {
    if (!world || !cull) return;
    let live = true;
    void (async () => {
      for (const [id, shape] of blockShapes()) {
        const part = world.parts.get(`block-${id}`),
          block = part?.group;
        if (block && live)
          await prepareShell(block, shape, () => wait(live ? 30 : 0));
        const near = part?.lod ? part.lod.near : block;
        if (block && near && live)
          await prepareCull(cull, id, block, near, shape, () => live);
      }
    })();
    return () => {
      live = false;
    };
  }, [world, joined, cull]);
  useEffect(() => openBlock(world, inside), [world, inside, joined]);
  // So does the next one while a passage leads the eye into it.
  useEffect(
    () => (throughTo === inside ? undefined : openBlock(world, throughTo)),
    [world, inside, throughTo, joined],
  );

  const allLamps = useMemo(
    () => withDoorLights(world?.lamps ?? [], PORTALS),
    [world],
  );
  useFrame((_, delta) => {
    time.value += Math.min(delta, 0.05);
    if (!world || !visible) return;
    world.update(camera, Boolean(inside));
    const { gatesOpen } = useClockStore.getState();
    for (const gate of world.gates)
      swingGate(gate, Boolean(gatesOpen[gate.id]), delta);
    if (still.current) {
      still.current.stirred ||= world.stirred();
      still.current.step(delta);
    }
    timer.lamps -= delta;
    if (timer.lamps > 0) return;
    timer.lamps = 0.25;
    const bright = skyAt(skyMinutes()).lamps,
      lamps = allLamps;
    nearestLamps(
      pretend.power.length
        ? lamps.filter((l) => powerAt(l[0], l[2]) > 0.5)
        : lamps,
      camera.position,
      bright,
      air.uLamps.value,
      OUTDOORS,
    );
    nearestPortals(PORTALS, camera.position, bright, air.uPortals.value);
  });

  return (
    <>
      {world && <primitive object={world.group} visible={visible} />}
      {film && (
        <Film
          bloom={quality.post}
          lens={quality.lens}
          ao={quality.ao}
          msaa={quality.msaa}
        />
      )}
    </>
  );
}

/** Bloom on bright things, and corner shading on strong computers. */
function Film({
  bloom,
  lens,
  ao,
  msaa,
}: {
  bloom: boolean;
  lens: boolean;
  ao: boolean;
  msaa: number;
}) {
  const { gl, scene, camera, size } = useThree();
  const dpr = useThree((s) => s.viewport.dpr);
  const { composer, corners, glow, glass } = useMemo(() => {
    const composer = new EffectComposer(
      gl,
      new WebGLRenderTarget(1, 1, {
        type: HalfFloatType,
        samples: msaa,
        ...(lens
          ? { depthTexture: new DepthTexture(1, 1, UnsignedIntType) }
          : {}),
      }),
    );
    composer.addPass(new RenderPass(scene, camera));
    // Directly after the scene: only there the picture and its depth lie in the same buffer.
    let glass: LensPass | undefined;
    if (lens) {
      glass = new LensPass(camera as PerspectiveCamera);
      composer.addPass(glass);
    }
    let corners: GTAOPass | undefined;
    if (ao) {
      corners = new GTAOPass(scene, camera, 1, 1);
      corners.updateGtaoMaterial({
        radius: 0.6,
        distanceExponent: 1.4,
        thickness: 1,
        scale: 1.1,
      });
      composer.addPass(corners);
    }
    const glow = new UnrealBloomPass(new Vector2(1, 1), 0.2, 0.55, 1.05);
    onlyValidColours(glow);
    composer.addPass(glow);
    composer.addPass(new OutputPass());
    return { composer, corners, glow, glass };
  }, [gl, scene, camera, lens, ao, msaa]);
  useEffect(
    () => () => {
      composer.passes.forEach((p) => p.dispose());
      composer.dispose();
    },
    [composer],
  );
  useEffect(() => {
    composer.setPixelRatio(dpr);
    composer.setSize(size.width, size.height);
    corners?.setSize(size.width * dpr, size.height * dpr);
  }, [composer, corners, size, dpr]);
  useEffect(() => {
    glow.enabled = bloom;
  }, [glow, bloom]);

  // Drawing into the film needs a second version of every shader. When it is
  // switched on during play they are built beside the running game: no freeze.
  const ready = useRef(false);
  useEffect(() => {
    // The passes themselves: without this each waits for its shader in the first frame.
    askAlone(gl, camera, passSamples(composer.passes));
    if (ready.current || !useSceneStore.getState().worldReady) {
      ready.current = true;
      return;
    }
    const before = gl.getRenderTarget();
    gl.setRenderTarget(composer.readBuffer);
    gl.compile(scene, camera);
    gl.setRenderTarget(before);
    const timer = setInterval(() => {
      const programs = (gl.info.programs ?? []) as unknown as {
        isReady?: () => boolean;
      }[];
      if (!programs.every((p) => p.isReady?.() ?? true)) return;
      ready.current = true;
      clearInterval(timer);
    }, 200);
    return () => clearInterval(timer);
  }, [gl, scene, camera, composer]);
  // Priority 1 takes over drawing from React Three Fiber.
  useFrame((_, delta) => {
    if (!curtainOpen()) return;
    glass?.prepare(
      delta,
      Boolean(useWorldStore.getState().location.buildingId),
    );
    if (ready.current) composer.render(delta);
    else gl.render(scene, camera);
  }, 1);
  return null;
}
