import {
  ACESFilmicToneMapping,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  WebGLRenderer,
} from 'three';
import { edged, photograph, trimmed } from '../../opening/cutout';
import { H, W } from '../../opening/kit';
import type { Cut } from '../../opening/kit';
import { actFor } from '../../realism/acts';
import type { ActName } from '../../realism/acts';
import { air, installHaze, makeSky } from '../../realism/atmosphere';
import { HeldThings } from '../../realism/held';
import { loadClips, loadPerson } from '../../realism/people';
import { gradeColours } from '../../realism/grade';
import { DEFAULT_AVATAR } from '../../systems/save';
import { skyAt } from '../../systems/sky';
import { CAST } from '../../opening/cast';
import type { Role } from '../../opening/cast';
import { CharacterRig, personFor } from '../../world/character-mesh';

// The cards of the opening film: people in the morning sun, cut out of the picture.
// scripts/build-opening-cards.mjs opens this page and writes public/intro.

/** Pixels of a card for one of the 1280 by 720. */
const SIZE = 1.4;
interface Card {
  who: Role;
  act: ActName;
  /** Seconds into the act. */
  at: number;
  far?: number;
  high?: number;
  fov?: number;
  /** Beside them, and what they do. */
  with?: { who: Role; act: ActName };
}
const CARDS: Record<string, Card> = {
  a: { who: 'bilal', act: 'photo.call', at: 0.7 },
  b: { who: 'zoya', act: 'social.waveFar', at: 0.7 },
  c: { who: 'tipu', act: 'photo.squatVictory', at: 0.9, high: 1 },
  d: { who: 'mina', act: 'photo.victory', at: 0.9 },
  e: { who: 'omar', act: 'photo.strong', at: 0.9 },
  friend: { who: 'saad', act: 'social.laughHand', at: 0.7 },
  guard: { who: 'guard', act: 'fight.stop', at: 0.7, far: 3 },
  mali: { who: 'mali', act: 'crowd.ohNo', at: 0.7, far: 2.9, high: 1.5 },
  girls: {
    who: 'zoya',
    act: 'social.laughHand',
    at: 0.7,
    far: 3,
    high: 1.4,
    fov: 36,
    with: { who: 'hira', act: 'photo.point' },
  },
  bat: {
    who: 'danish',
    act: 'photo.call',
    at: 0.8,
    far: 2.9,
    high: 1.5,
    fov: 36,
  },
  chai: { who: 'tipu', act: 'fight.hands', at: 0.7, far: 2.7 },
};

installHaze();
gradeColours();
const gl = new WebGLRenderer({ antialias: true });
gl.setSize(W, H);
gl.toneMapping = ACESFilmicToneMapping;
gl.shadowMap.enabled = true;
document.body.append(gl.domElement);
const scene = new Scene(),
  camera = new PerspectiveCamera(34, W / H, 0.05, 700);
camera.layers.enable(1);
const l = skyAt(8 * 60);
air.uHorizon.value.setRGB(...l.horizon);
air.uMiddle.value.setRGB(...l.middle);
air.uZenith.value.setRGB(...l.zenith);
air.uSunColor.value.setRGB(...l.light);
air.uSunDir.value.set(...l.direction);
air.uDay.value = l.day;
air.uGlow.value.set(...l.sun, l.glow);
gl.toneMappingExposure = l.exposure;
scene.environmentIntensity = 0.75 + 0.75 * l.day;
const studio = new Scene();
studio.add(makeSky(false));
scene.environment = new PMREMGenerator(gl).fromScene(
  studio,
  0,
  0.1,
  1000,
).texture;
const sun = new DirectionalLight(0xffffff, l.strength),
  fill = new HemisphereLight(0xffffff, 0x332b21, 0.35 + 0.5 * l.day);
sun.color.setRGB(...l.light);
fill.color.setRGB(...l.middle);
sun.position.copy(air.uSunDir.value).multiplyScalar(60);
sun.castShadow = true;
sun.shadow.mapSize.setScalar(4096);
Object.assign(sun.shadow.camera, {
  left: -3,
  right: 3,
  top: 3,
  bottom: -3,
  near: 10,
  far: 100,
});
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target, fill);

const clips = await loadClips();
const waitFor = async (done: () => boolean) => {
  while (!done()) await new Promise((go) => setTimeout(go, 50));
};
const held = new HeldThings(scene);

async function make(card: Card): Promise<Cut> {
  const people = await Promise.all(
    [{ who: card.who, act: card.act }, ...(card.with ? [card.with] : [])].map(
      async ({ who, act }, i) => {
        const look = { ...DEFAULT_AVATAR, ...CAST[who] };
        await loadPerson(personFor(look.body, look));
        const rig = new CharacterRig(look.body, look);
        scene.add(rig.group);
        await waitFor(() => rig.ready && Boolean(actFor(act, clips)));
        rig.group.position.z = card.with ? (i ? -0.36 : 0.36) : 0;
        // Face to the sun and to the camera.
        rig.group.rotation.y =
          -Math.PI / 2 - 0.45 + (card.with ? 0.3 + 0.3 * i : 0.35);
        return { rig, act };
      },
    ),
  );
  const pose = (dt: number) => {
    for (const { rig, act } of people)
      rig.move({ state: 'idle', distance: 0, dt, act });
    held.begin();
    people.forEach(({ rig }) => held.add(rig));
    held.end();
  };
  // An act is bent for its body when it is first played.
  for (let i = 0; i < 8; i += 1) {
    pose(1 / 30);
    await new Promise((go) => setTimeout(go, 30));
  }
  for (const { rig } of people) rig.move({ state: 'idle', distance: 0, dt: 2 });
  for (let t = 0; t < card.at; t += 1 / 30) pose(1 / 30);
  const far = card.far ?? 2.6,
    high = card.high ?? 1.45;
  camera.fov = card.fov ?? 34;
  camera.position.set(far, high, far * 0.12);
  camera.lookAt(0, high - 0.12, 0);
  camera.updateProjectionMatrix();
  const photo = () => {
    const things = scene.children.filter(
      (o) => o.visible && o instanceof Mesh && o.name.startsWith('held:'),
    );
    return photograph(
      gl,
      scene,
      camera,
      [...people.map(({ rig }) => rig.group), ...things],
      SIZE,
      l.exposure * 0.7,
    );
  };
  const speaker = people[0]!.rig;
  let shut = photo(),
    open = shut,
    box: ReturnType<typeof differ>;
  // Until nothing but the mouth moves between the two pictures.
  for (let i = 0; i < 8; i += 1) {
    people.forEach(({ rig }) => (rig.mouth = 0));
    pose(0);
    shut = photo();
    speaker.mouth = 1;
    pose(0);
    open = photo();
    box = differ(shut, open);
    if (box && box[2] < 120 * SIZE && box[3] < 120 * SIZE) break;
    await new Promise((go) => setTimeout(go, 200));
  }
  const cut = edged(shut);
  for (const { rig } of people) {
    rig.group.removeFromParent();
    rig.dispose();
  }
  return box ? { ...cut, mouth: trimmed(open, box, SIZE) } : cut;
}

/** Where two pictures are not the same: the mouth. */
function differ(a: HTMLCanvasElement, b: HTMLCanvasElement) {
  const [p, q] = [a, b].map(
    (c) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data,
  ) as [Uint8ClampedArray, Uint8ClampedArray];
  let [x0, y0, x1, y1] = [a.width, a.height, 0, 0];
  for (let i = 0; i < p.length; i += 4) {
    if (
      Math.abs(p[i]! - q[i]!) +
        Math.abs(p[i + 1]! - q[i + 1]!) +
        Math.abs(p[i + 2]! - q[i + 2]!) <
      14
    )
      continue;
    const x = (i / 4) % a.width,
      y = Math.floor(i / 4 / a.width);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return x1 > x0
    ? ([x0 - 3, y0 - 3, x1 - x0 + 7, y1 - y0 + 7] as const)
    : undefined;
}

const flat = ({ image, at, size }: Pick<Cut, 'image' | 'at' | 'size'>) => ({
  data: (image as HTMLCanvasElement).toDataURL('image/webp', 0.86),
  at,
  size,
});
Object.assign(window, {
  cards: Object.keys(CARDS),
  card: async (id: string) => {
    const c = await make(CARDS[id]!);
    return { ...flat(c), ...(c.mouth ? { mouth: flat(c.mouth) } : {}) };
  },
});
document.title = 'ready';
