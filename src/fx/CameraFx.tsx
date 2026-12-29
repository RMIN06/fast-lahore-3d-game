import { useFrame, useThree } from '@react-three/fiber';
import { Quaternion, Vector3 } from 'three';
import { stepClear } from '../realism/clear-view';
import { usePlayerStore } from '../state/player-store';
import { ear } from './ear';
import { fx } from './screen';

const before = { position: new Vector3(), turn: new Quaternion(), on: false };
const side = new Vector3(),
  roll = new Quaternion(),
  axis = new Vector3(0, 0, 1);

/** First of all: takes the shaking of the last picture back, so nobody adds to it. */
export function CameraRest() {
  const { camera } = useThree();
  useFrame(() => {
    if (!before.on) return;
    before.on = false;
    camera.position.copy(before.position);
    camera.quaternion.copy(before.turn);
  });
  return null;
}

/** Last of all: shakes the camera of whoever moves it, and tells the ear where it is. */
export function CameraFx() {
  const { camera } = useThree();
  useFrame(({ clock }, delta) => {
    stepClear(delta, usePlayerStore.getState().mode === 'third');
    side.set(1, 0, 0).applyQuaternion(camera.quaternion);
    ear.x = camera.position.x;
    ear.y = camera.position.y;
    ear.z = camera.position.z;
    const flat = Math.hypot(side.x, side.z) || 1;
    ear.rx = side.x / flat;
    ear.rz = side.z / flat;
    const s = fx.shake;
    if (s.left <= 0) return;
    before.position.copy(camera.position);
    before.turn.copy(camera.quaternion);
    before.on = true;
    const k = s.left / s.long,
      power = s.strength * k * k,
      t = clock.elapsedTime * s.speed;
    // Three waves that never meet: it does not look like a machine.
    camera.position.addScaledVector(
      side,
      power * (Math.sin(t * 1.31) + 0.6 * Math.sin(t * 2.77 + 1)),
    );
    camera.position.y +=
      power * (Math.sin(t * 1.73 + 2) + 0.5 * Math.sin(t * 3.19));
    camera.quaternion.multiply(
      roll.setFromAxisAngle(axis, power * 0.12 * Math.sin(t * 1.11 + 0.5)),
    );
  });
  return null;
}
