import { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { PMREMGenerator } from 'three';
import type { Group } from 'three';
import { prefersStill } from '../ui/motion';
import { framed } from './frame';
import { buildItem, LIES_FLAT } from './models';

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
