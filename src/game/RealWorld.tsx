import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  HalfFloatType,
  Material,
  Mesh,
  MeshBasicMaterial,
  Vector2,
  WebGLRenderTarget,
} from 'three';
import type { Camera, Scene, WebGLRenderer } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { useAppStore } from '../state/app-store';
import { useSceneStore } from '../state/scene-store';
import { useWorldStore } from '../state/world-store';
import { presetOf } from '../systems/presets';
import { skyAt } from '../systems/sky';
import { useClockStore } from '../state/clock-store';
import { powerAt, pretend, skyMinutes } from '../state/pretend';
import { air } from '../realism/atmosphere';
import { nearestLamps } from '../realism/lamps';
import { time } from '../realism/materials';
import { coloursReady, loadDetails } from '../realism/pictures';
import { prepare } from '../realism/prepare';
import { setRoom } from '../realism/plants-material';
import { loadWorld, swingGate } from '../realism/world';
import type { World } from '../realism/world';
import { loadFurniture } from '../realism/furniture';
import { roomSamples } from '../realism/rooms-materials';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';

// The realistic campus built in Blender (docs/REALISM.md), in the game.

/** Draws nothing but still throws shadows: a block seen from inside. */
const ghost = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

const restOf = () => (useSceneStore.getState().worldReady ? 50 : 0);

/** Everything the player can meet is on the graphics chip before play starts. */
async function ready(
  gl: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  world: World,
): Promise<void> {
  const { post } = presetOf(useAppStore.getState().settings);
  await Promise.race([coloursReady(), wait(20_000)]);
  // Already downloaded on most visits; otherwise the bumps follow during play.
  await Promise.race([loadDetails(gl, restOf), wait(1500)]);
  const rooms = roomSamples(Math.min(8, gl.capabilities.getMaxAnisotropy()));
  await prepare(gl, scene, camera, world.group, post);
  await prepare(gl, scene, camera, rooms, post);
  // Furniture and doors join the scene by themselves (Fixtures).
  await loadFurniture().catch(() => undefined);
  await prepare(gl, scene, camera, scene, post);
}

export function RealWorld({ visible }: { visible: boolean }) {
  const { gl, scene, camera } = useThree();
  const settings = useAppStore((s) => s.settings);
  const step = useSceneStore((s) => s.step);
  const inside = useWorldStore((s) => s.location.buildingId);
  const [world, setWorld] = useState<World>();
  const [failure, setFailure] = useState<unknown>();
  if (failure) throw failure; // shown by GameErrorBoundary
  const quality = presetOf(settings);
  // Once on, the film pass stays for this visit (without its glow): taking it
  // away would need yet another version of every shader.
  const [film, setFilm] = useState(quality.post);
  if (quality.post && !film) setFilm(true);
  const timer = useMemo(() => ({ lamps: 0 }), []);

  useEffect(() => {
    let live = true;
    useSceneStore.setState({ worldReady: false, loaded: 0 });
    void loadWorld(
      {
        ...presetOf(useAppStore.getState().settings),
        aniso: Math.min(8, gl.capabilities.getMaxAnisotropy()),
      },
      undefined,
      (loaded, total) => live && useSceneStore.setState({ loaded, total }),
    )
      .then(async (w) => {
        // Not fatal: without it things are only prepared when first seen.
        if (live)
          await ready(gl, scene, camera, w).catch((error) =>
            console.warn('Campus not prepared', error),
          );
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
    };
  }, [gl, scene, camera]);
  useEffect(() => () => world?.dispose(), [world]);

  // `step` changes what presetOf returns in Automatic.
  useEffect(() => world?.apply(quality), [world, quality, step]);

  // Inside a block its outer shell turns invisible but keeps the sun out.
  useEffect(() => {
    if (!world || !inside) return;
    const swapped: [Mesh, Material][] = [];
    world.parts.get(`block-${inside}`)?.group.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      // Interiors hides the dark box behind an open door by this name.
      if ((o.material as Material).name === 'doorway') return;
      swapped.push([o, o.material as Material]);
      o.material = ghost;
    });
    return () =>
      swapped.forEach(([mesh, material]) => (mesh.material = material));
  }, [world, inside]);

  // Trees stand close to the walls: their branches must not reach into the rooms.
  useEffect(() => {
    const layout = interiorLayouts(loadedCampus.campus).find(
      (l) => l.buildingId === inside,
    );
    if (!layout) return;
    const { frame, interior: r } = layout,
      wall = 0.35;
    setRoom({
      origin: frame.origin,
      u: frame.u,
      size: [r.u0 - wall, r.u1 + wall, r.v0 - wall, r.v1 + wall],
    });
    return () => setRoom();
  }, [inside]);

  useFrame((_, delta) => {
    time.value += Math.min(delta, 0.05);
    if (!world || !visible) return;
    world.update(camera);
    const { gatesOpen } = useClockStore.getState();
    for (const gate of world.gates)
      swingGate(gate, Boolean(gatesOpen[gate.id]), delta);
    timer.lamps -= delta;
    if (timer.lamps > 0) return;
    timer.lamps = 0.25;
    nearestLamps(
      pretend.power.length
        ? world.lamps.filter((l) => powerAt(l[0], l[2]) > 0.5)
        : world.lamps,
      camera.position,
      skyAt(skyMinutes()).lamps,
      air.uLamps.value,
    );
  });

  return (
    <>
      {world && <primitive object={world.group} visible={visible} />}
      {film && (
        <Film bloom={quality.post} ao={quality.ao} msaa={quality.msaa} />
      )}
    </>
  );
}

/** Bloom on bright things, and corner shading on strong computers. */
function Film({
  bloom,
  ao,
  msaa,
}: {
  bloom: boolean;
  ao: boolean;
  msaa: number;
}) {
  const { gl, scene, camera, size } = useThree();
  const dpr = useThree((s) => s.viewport.dpr);
  const { composer, corners, glow } = useMemo(() => {
    const composer = new EffectComposer(
      gl,
      new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: msaa }),
    );
    composer.addPass(new RenderPass(scene, camera));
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
    composer.addPass(glow);
    composer.addPass(new OutputPass());
    return { composer, corners, glow };
  }, [gl, scene, camera, ao, msaa]);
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
    if (ready.current) composer.render(delta);
    else gl.render(scene, camera);
  }, 1);
  return null;
}
