import { skinOf } from '../systems/wardrobe';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { Color } from 'three';
import type { Group } from 'three';
import { proportions, statePose } from '../systems/character';
import type { Avatar } from '../systems/save';
import { loadPerson } from '../realism/people';
import { CharacterRig, personFor } from '../world/character-mesh';
import { wearOwnFace } from '../world/own-figure';
import { prefersStill } from './motion';

/** The figure looks a little to the left, at the guard. Characters face -Z, the camera looks from +Z. */
const AHEAD = Math.PI - 0.42;
/** With the face of the player it looks at the player. */
const AT_YOU = Math.PI;
/** Where the camera stands and looks (m): the whole figure, and head and shoulders. */
const WHOLE = { y: 1.15, z: 5.2, at: 0.93 },
  /** From the eyes. */
  CLOSE = { y: 0.03, z: 1.75, at: -0.13 };
/** A change of clothes is one quick turn (s); the clothes change while the back is seen. */
const TURN_S = 0.52,
  CHANGE_AT = 0.45;
/** The card photo is drawn again this often (s). */
const PHOTO_EVERY = 0.1;
/** Head and shoulders in the picture of the whole figure: middle, top and height of the cut. */
const FACE = { x: 0.5, y: 0.075, h: 0.27 };

/** Another body needs the turn; colours, prints and glasses are put on at once. */
const sameBody = (a: Avatar, b: Avatar) =>
  a.body === b.body && a.hair === b.hair && a.wear?.suit === b.wear?.suit;
/** Pulled so far across (px) the figure has turned once. */
const PULL = 420;

/** The same character the game uses, breathing, turned a little by the mouse; pulled, it turns round. */
function Person({
  avatar,
  photo,
  pulled,
  atYou = false,
  close = false,
}: {
  avatar: Avatar;
  photo?: RefObject<HTMLCanvasElement> | undefined;
  atYou?: boolean | undefined;
  close?: boolean | undefined;
  pulled?: RefObject<number> | undefined;
}) {
  const still = useMemo(prefersStill, []);
  const [worn, setWorn] = useState(avatar);
  const rig = useMemo(() => new CharacterRig(worn.body, worn), [worn]);
  const p = useMemo(() => proportions(worn.body), [worn.body]);
  const turn = useRef<Group>(null);
  const mouse = useRef(0);
  const spin = useRef(1);
  const next = useRef(avatar);
  const since = useRef(0);
  const ahead = useRef(atYou ? AT_YOU : AHEAD);
  const near = useRef(0);
  useEffect(() => () => rig.dispose(), [rig]);
  const tone = skinOf(avatar);
  useEffect(() => wearOwnFace(rig, rig.person, tone), [rig, tone]);
  useEffect(() => {
    // Colours go on at once, also while another cut of hair is still on its way.
    if (avatar.body !== worn.body) return;
    rig.dress(avatar.wear);
    rig.tint(new Color(avatar.outfitColor), new Color(skinOf(avatar)));
  }, [rig, worn, avatar]);
  useEffect(() => {
    const before = next.current;
    if (before === avatar) return;
    const change = () => {
      next.current = avatar;
      const print = (a: Avatar) => `${a.wear?.cloth}${a.wear?.print}`;
      if (sameBody(before, avatar) && print(before) === print(avatar)) return;
      if (still) setWorn(avatar);
      // A second choice during the turn is taken along, not queued.
      else if (spin.current >= CHANGE_AT) spin.current = 0;
    };
    if (sameBody(before, avatar)) {
      change();
      return;
    }
    // Another body is a file of its own: the old figure stays until it is here.
    let wanted = true;
    loadPerson(personFor(avatar.body, avatar)).then(
      () => wanted && change(),
      () => undefined,
    );
    return () => {
      wanted = false;
    };
  }, [avatar, still]);
  useEffect(() => {
    const move = (event: PointerEvent) => {
      mouse.current = (event.clientX / window.innerWidth) * 2 - 1;
    };
    window.addEventListener('pointermove', move);
    return () => window.removeEventListener('pointermove', move);
  }, []);
  // Priority 1: this component draws, so that the photo is taken of the same moment.
  useFrame(({ clock, gl, scene, camera }, delta) => {
    rig.applyPose(statePose(p, 'idle', still ? 0 : clock.elapsedTime));
    const ease = still ? 1 : 1 - Math.exp(-delta * 5);
    ahead.current += ((atYou ? AT_YOU : AHEAD) - ahead.current) * ease;
    near.current += (Number(close) - near.current) * ease;
    const eyes = p.height * 0.935;
    const mix = (a: number, b: number) => a + (b - a) * near.current;
    camera.position.set(0, mix(WHOLE.y, eyes + CLOSE.y), mix(WHOLE.z, CLOSE.z));
    camera.lookAt(0, mix(WHOLE.at, eyes + CLOSE.at), 0);
    const g = turn.current;
    if (g) {
      const before = spin.current;
      spin.current = Math.min(1, before + delta / TURN_S);
      if (before < CHANGE_AT && spin.current >= CHANGE_AT)
        setWorn((was) => (sameBody(was, next.current) ? was : next.current));
      const k = 1 - (1 - spin.current) ** 3;
      const lean = still ? 0 : mouse.current * 0.4;
      const by = ((pulled?.current ?? 0) / PULL) * Math.PI * 2;
      g.rotation.y = ahead.current - lean + by + (k - 1) * Math.PI * 2;
    }
    gl.render(scene, camera);
    since.current += delta;
    const card = photo?.current;
    // From close by the cut for the card would be somewhere else.
    if (!card || since.current < PHOTO_EVERY || near.current > 0.01) return;
    since.current = 0;
    const pen = card.getContext('2d'),
      from = gl.domElement;
    if (!pen) return;
    const h = from.height * FACE.h,
      w = (h * card.width) / card.height;
    pen.clearRect(0, 0, card.width, card.height);
    pen.drawImage(
      from,
      from.width * FACE.x - w / 2,
      from.height * FACE.y,
      w,
      h,
      0,
      0,
      card.width,
      card.height,
    );
  }, 1);
  return (
    <group ref={turn} rotation={[0, AHEAD, 0]}>
      <primitive object={rig.group} />
    </group>
  );
}

export default function AvatarScene({
  avatar,
  photo,
  pulled,
  atYou,
  close,
}: {
  avatar: Avatar;
  photo?: RefObject<HTMLCanvasElement> | undefined;
  /** It looks at the player and not at the guard. */
  atYou?: boolean | undefined;
  /** Head and shoulders in place of the whole figure. */
  close?: boolean | undefined;
  /** How far the figure was pulled to the right (px). */
  pulled?: RefObject<number> | undefined;
}) {
  return (
    <Canvas
      camera={{ position: [0, 1.15, 5.2], fov: 22 }}
      dpr={[1, 1.5]}
      // The sheet is scaled by CSS: measure its layout size.
      resize={{ offsetSize: true }}
      gl={{ alpha: true, powerPreference: 'low-power' }}
      onCreated={({ camera }) => camera.lookAt(0, 0.93, 0)}
      aria-hidden
    >
      {/* Morning at the gate: a low sun from the right, blue sky from the left. */}
      <hemisphereLight args={['#dfe6ff', '#a8805c', 1.9]} />
      <directionalLight
        position={[2.6, 2.6, 2.6]}
        intensity={atYou ? 2.3 : 3.4}
        color="#ffd9a0"
      />
      {/* The face of the player is lit from the front as well, or half of it is in the dark. */}
      {atYou && (
        <directionalLight
          position={[-0.8, 1.9, 4]}
          intensity={1.3}
          color="#fff1e0"
        />
      )}
      <directionalLight
        position={[-2.5, 2.5, -2.5]}
        intensity={2.2}
        color="#b7d0ff"
      />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.002, 0]}>
        <circleGeometry args={[0.36, 40]} />
        <meshBasicMaterial color="#1a1024" transparent opacity={0.4} />
      </mesh>
      <Person
        avatar={avatar}
        photo={photo}
        pulled={pulled}
        atYou={atYou}
        close={close}
      />
    </Canvas>
  );
}
