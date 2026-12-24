import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { PMREMGenerator } from 'three';
import type { Group } from 'three';
import { prefersStill } from '../ui/motion';
import { framed } from './frame';
import { buildBox, buildItem, LIES_FLAT, WHEELS, wheelTurn } from './models';

/** Soft room light, so that brass has something to shine with. */
function Light() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const maker = new PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const target = maker.fromScene(room, 0.03);
    scene.environment = target.texture;
    return () => {
      scene.environment = null;
      target.dispose();
      room.dispose();
      maker.dispose();
    };
  }, [gl, scene]);
  return (
    <>
      <directionalLight
        position={[-1.5, 3, 2.5]}
        intensity={2}
        color="#ffe2b0"
      />
      <directionalLight
        position={[2.5, 1.5, -2]}
        intensity={1.4}
        color="#8fc2ff"
      />
    </>
  );
}

function Item({ id }: { id: string }) {
  const thing = useMemo(() => {
    const built = buildItem(id);
    return { built, holder: framed(built, LIES_FLAT.has(id)) };
  }, [id]);
  useEffect(() => () => thing.built.dispose(), [thing]);
  const turn = useRef<Group>(null);
  const drag = useRef<number>();
  const speed = useRef(prefersStill() ? 0 : 0.55);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (drag.current === undefined || !turn.current) return;
      turn.current.rotation.y += (e.clientX - drag.current) * 0.012;
      drag.current = e.clientX;
    };
    const up = () => {
      drag.current = undefined;
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, []);
  useFrame(({ clock }, dt) => {
    const beat = thing.built.parts.beat;
    if (beat && speed.current)
      beat.scale.setScalar(1 + Math.sin(clock.elapsedTime * 5) * 0.06);
    if (turn.current && drag.current === undefined)
      turn.current.rotation.y += dt * speed.current;
  });
  return (
    <group
      ref={turn}
      rotation={[0, LIES_FLAT.has(id) ? 0 : -0.4, 0]}
      onPointerDown={(e) => {
        drag.current = e.nativeEvent.clientX;
      }}
    >
      <primitive object={thing.holder} />
    </group>
  );
}

/** One found thing, slowly turning; the mouse turns it by hand. */
export function ItemView({ id }: { id: string }) {
  return (
    <div className="mystery-view" data-testid="item-view">
      <Canvas
        camera={{ position: [0, 0.45, 2.35], fov: 32 }}
        dpr={[1, 1.5]}
        gl={{ alpha: true, powerPreference: 'low-power' }}
        onCreated={({ camera }) => camera.lookAt(0, 0, 0)}
        aria-hidden
      >
        <Light />
        <Item id={id} key={id} />
      </Canvas>
    </div>
  );
}

function Chest({
  digits,
  chosen,
  open,
  shake,
  inside,
}: {
  digits: readonly number[];
  chosen: number;
  open: boolean;
  shake: number;
  inside: 'key' | 'letter' | 'medal';
}) {
  const box = useMemo(() => buildBox(inside), [inside]);
  useEffect(() => () => box.dispose(), [box]);
  const turns = useRef(digits.map(wheelTurn));
  const shaken = useRef({ count: shake, left: 0 });
  const opened = useRef(0);
  const still = useMemo(prefersStill, []);
  useFrame(({ camera }, raw) => {
    const dt = Math.min(raw, 0.05);
    for (let i = 0; i < WHEELS; i += 1) {
      const now = turns.current[i]!;
      const way = wheelTurn(digits[i]!) - now;
      // The short way round, falling into the tooth.
      turns.current[i] =
        now +
        Math.atan2(Math.sin(way), Math.cos(way)) * (1 - Math.exp(-dt * 16));
      const wheel = box.parts[`wheel${i}`]!;
      wheel.rotation.x = turns.current[i]!;
      const want = i === chosen && !open ? 1.09 : 1;
      wheel.scale.y += (want - wheel.scale.y) * Math.min(1, dt * 12);
      wheel.scale.z = wheel.scale.y;
    }
    if (shaken.current.count !== shake)
      shaken.current = { count: shake, left: still ? 0 : 0.45 };
    shaken.current.left = Math.max(0, shaken.current.left - dt);
    box.group.rotation.z =
      Math.sin(shaken.current.left * 60) * shaken.current.left * 0.06;
    // A moment of nothing, then the lid.
    opened.current = open ? opened.current + dt : 0;
    const t = Math.min(1, Math.max(0, (opened.current - 0.35) / 1.5)),
      up = 1 - (1 - t) ** 3;
    box.parts.lid!.rotation.x = -up * 1.95;
    const rise = Math.min(1, Math.max(0, (opened.current - 1.1) / 1.6)),
      r = rise * rise * (3 - 2 * rise);
    const treasure = box.parts.treasure!;
    treasure.position.y = 0.05 + r * 0.17;
    treasure.rotation.x = r * 0.75;
    treasure.rotation.y = still ? 0 : r * Math.sin(opened.current * 0.9) * 0.5;
    treasure.scale.setScalar(1 + r * 0.35);
    // Close to read the wheels, further back when the lid goes up.
    camera.position.set(0.04, 0.2 + up * 0.25, 0.6 + up * 0.36);
    camera.lookAt(0, 0.075 + up * 0.075, 0);
  });
  return <primitive object={box.group} />;
}

/** The brass box with its four number wheels. */
export function BoxView(props: Parameters<typeof Chest>[0]) {
  return (
    <div className="mystery-view mystery-view--box" data-testid="box-view">
      <Canvas
        camera={{ position: [0.04, 0.2, 0.6], fov: 34 }}
        dpr={[1, 1.75]}
        gl={{ alpha: true, powerPreference: 'low-power' }}
        aria-hidden
      >
        <Light />
        <Chest {...props} />
      </Canvas>
    </div>
  );
}
