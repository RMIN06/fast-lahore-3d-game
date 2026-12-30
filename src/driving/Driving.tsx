import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { PerspectiveCamera } from 'three';
import { useAppStore } from '../state/app-store';
import { physicsRef } from '../state/minigame-store';
import { DEFAULT_AVATAR } from '../systems/save';
import { Fresh } from '../realism/fresh';
import { parkedField } from '../realism/vehicles';
import { presetOf } from '../systems/presets';
import { connect } from './api';
import { Drive } from './drive';
import { driver } from './hook';

/** Cars and motorbikes one can drive: only the wiring, see drive.ts. */
export default function Driving() {
  const { camera, scene, gl } = useThree();
  const drive = useRef<Drive>();
  const world = useRef<object>();
  const avatar = useAppStore((s) => s.profile?.avatar ?? DEFAULT_AVATAR);
  const latest = useRef(avatar);
  latest.current = avatar;

  const end = useRef(() => {
    connect(undefined);
    drive.current?.dispose();
    drive.current = undefined;
  }).current;
  useEffect(() => end, [end]);
  // The first car near the player stopped the picture for as long as its shader took.
  const fresh = useMemo(
    () => new Fresh(gl, scene, camera),
    [gl, scene, camera],
  );
  useEffect(() => () => fresh.dispose(), [fresh]);

  useFrame((_, delta) => {
    const physics = physicsRef.current?.world;
    // Another body has another physics world.
    if (drive.current && physics !== world.current) end();
    if (!drive.current) {
      if (!physics || !driver.rig || !parkedField.current) return;
      world.current = physics;
      drive.current = new Drive(camera as PerspectiveCamera, latest.current);
      scene.add(drive.current.garage.root);
      connect(drive.current);
      if (import.meta.env.DEV)
        (window as unknown as { __drive?: Drive }).__drive = drive.current;
    }
    drive.current.setAvatar(latest.current);
    drive.current.update(delta);
    fresh.look(
      drive.current.garage.root,
      presetOf(useAppStore.getState().settings).post,
    );
  });
  return null;
}
