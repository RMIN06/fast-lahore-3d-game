import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import type { Group } from 'three';
import { proportions, statePose } from '../systems/character';
import type { Avatar } from '../systems/save';
import { CharacterRig } from '../world/character-mesh';
import { favour } from '../world/downloads';
import { prefersStill } from './motion';

/** The same character the game uses, breathing, turned a little by the mouse. */
function Person({ avatar }: { avatar: Avatar }) {
  const rig = useMemo(() => new CharacterRig(avatar.body, avatar), [avatar]);
  const p = useMemo(() => proportions(avatar.body), [avatar.body]);
  const turn = useRef<Group>(null);
  const still = useMemo(prefersStill, []);
  const mouse = useRef(0);
  useEffect(() => () => rig.dispose(), [rig]);
  useEffect(() => {
    const move = (event: PointerEvent) => {
      mouse.current = (event.clientX / window.innerWidth) * 2 - 1;
    };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, []);
  useFrame(({ clock }, delta) => {
    rig.applyPose(statePose(p, 'idle', still ? 0 : clock.elapsedTime));
    const g = turn.current;
    if (!g) return;
    // Characters face -Z; the camera looks from +Z.
    const to = Math.PI + 0.32 - (still ? 0 : mouse.current * 0.55);
    g.rotation.y += (to - g.rotation.y) * Math.min(1, delta * 4);
  });
  return (
    <group ref={turn} rotation={[0, Math.PI + 0.32, 0]}>
      <primitive object={rig.group} />
    </group>
  );
}

export default function AvatarScene({ avatar }: { avatar: Avatar }) {
  // Before the figure below asks for its body.
  useLayoutEffect(() => favour('world/people/'), []);
  return (
    <Canvas
      camera={{ position: [0, 1.15, 4.3], fov: 27 }}
      dpr={[1, 1.5]}
      // The stage is turned and scaled by CSS: measure its layout size.
      resize={{ offsetSize: true }}
      gl={{ alpha: true, powerPreference: 'low-power' }}
      onCreated={({ camera }) => camera.lookAt(0, 0.93, 0)}
      aria-hidden
    >
      {/* Dusk outside the arch: a warm lamp from the left, blue sky behind. */}
      <hemisphereLight args={['#aab4f0', '#6b3b33', 1.5]} />
      <directionalLight position={[-2.4, 3, 3]} intensity={3} color="#ffd9a8" />
      <directionalLight
        position={[2.5, 2.5, -2.5]}
        intensity={3.2}
        color="#7fb4ff"
      />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
        <circleGeometry args={[0.34, 40]} />
        <meshBasicMaterial color="#0a0d22" transparent opacity={0.45} />
      </mesh>
      <Person avatar={avatar} />
    </Canvas>
  );
}
