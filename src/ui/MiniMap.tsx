import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { walkRef } from '../state/guide-store';
import { metresLeft, metresText } from '../systems/guide';
import type { Point } from '../systems/guide';
import { useHudStore } from './hud/store';
import groundJson from '../../data/details/ground.json';
import { nearest } from '../driving/api';
import { driver } from '../driving/hook';
import { useFightStore } from '../fight/store';
import { useGroupPhotoStore } from '../group-photo/store';
import { useAppStore } from '../state/app-store';
import { useCameraStore } from '../state/camera-store';
import { useFaithStore } from '../state/faith-store';
import { useGuideStore } from '../state/guide-store';
import { physicsRef, useMiniGameStore } from '../state/minigame-store';
import { usePlayerStore } from '../state/player-store';
import { useTaskStore } from '../state/task-store';
import { useWorldStore } from '../state/world-store';
import type { FloorLayout } from '../systems/interior';
import type { Vec3 } from '../systems/player-controller';
import { useTutorialStore } from '../tutorials/store';
import type { Vec2 } from '../types/campus';
import { loadedCampus } from '../world/campus';
import type { GroundMap } from '../world/ground-map';
import { interiorLayouts } from '../world/interiors';
import { signLetter } from '../world/signs';
import { mapFriends } from './menus/map-friends';
import { FriendDots } from './minimap-friends';
import { mapBlocks, mapGoals, onePin } from './map-model';
import type { MapBlock } from './map-model';
import {
  areaOf,
  boxOf,
  DRAWN,
  mapShown,
  MARK_AT,
  onMap,
  REACH,
  reachAfter,
  reachFor,
  routeOnSheet,
  sheetTransform,
  SMALL_ROOM,
  speedAfter,
  unwound,
} from './minimap-model';
import './minimap.css';

// The small map in the lower left corner: a lying rectangle with round corners, the
// player's mark low in it. The campus is drawn once into a picture; after that the
// picture only moves, by CSS, twenty times a second, and React draws nothing while
// one walks. A rose line shows the way to the goal and a number how far it is. It
// steps back when one runs or drives, and it turns red with the place they search
// while somebody is after the player. Nothing here is drawn by the 3D engine.
// Where the people of the campus are, and when they pray, is never on it. Friends of
// the own room are: a dot in their colour.

const GROUND = groundJson as GroundMap;
/** Seconds between two moves; the CSS glides over the gap. */
const EVERY = 0.048;
/** Seconds between two looks whether the car last driven still stands there. */
const LOOK = 1;
/** Seconds between two looks for the way to the goal, and the steps after which the line is laid again (m). */
const LOOK_WAY = 1.5,
  LAY = 0.7;

/** Paving, lawn and plants, in the order of the ground data (red, green, blue). */
const SOIL = [
  [96, 84, 128],
  [58, 132, 104],
  [40, 104, 92],
] as const;
const AREA: Record<string, string> = {
  path: '#d9b9a6',
  parking: '#6b5f92',
  court: '#14b3ab',
  ground: '#5fae6b',
  cafe: '#ffb224',
  shop: '#ffb224',
  water_feature: '#58cfe6',
};
const LINE = '#fff7ea';

const corner: Vec2 = [GROUND.origin[0], GROUND.origin[1]];
const px = ([x, z]: Readonly<Vec2>): Vec2 => [
  (x - corner[0]) * DRAWN,
  (z - corner[1]) * DRAWN,
];
function trace(c: CanvasRenderingContext2D, polygon: readonly Vec2[]) {
  polygon.forEach((p, i) => (i ? c.lineTo(...px(p)) : c.moveTo(...px(p))));
  c.closePath();
}
function shape(
  c: CanvasRenderingContext2D,
  polygon: readonly Vec2[],
  fill?: string,
  line?: string,
  width = 2,
) {
  c.beginPath();
  trace(c, polygon);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (line) {
    c.strokeStyle = line;
    c.lineWidth = width;
    c.stroke();
  }
}

/** The ground as the game knows it, one point per cell. */
function soil(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = GROUND.width;
  canvas.height = GROUND.rows.length;
  const c = canvas.getContext('2d')!;
  const image = c.createImageData(canvas.width, canvas.height);
  let at = 0;
  for (const row of GROUND.rows)
    row.forEach((run, i) => {
      const [r, g, b] = SOIL[i % 3]!;
      for (let n = 0; n < run; n += 1, at += 4) {
        image.data[at] = r;
        image.data[at + 1] = g;
        image.data[at + 2] = b;
        image.data[at + 3] = 255;
      }
    });
  c.putImageData(image, 0, 0);
  return canvas;
}

function drawCampus(canvas: HTMLCanvasElement, blocks: readonly MapBlock[]) {
  const { campus } = loadedCampus;
  canvas.width = Math.round(GROUND.width * GROUND.cell * DRAWN);
  canvas.height = Math.round(GROUND.rows.length * GROUND.cell * DRAWN);
  const c = canvas.getContext('2d');
  if (!c) return;
  c.lineJoin = 'round';
  c.drawImage(soil(), 0, 0, canvas.width, canvas.height);
  for (const area of campus.areas) {
    const fill = AREA[area.kind];
    if (area.polygon && fill)
      shape(c, area.polygon, fill, area.kind === 'court' ? LINE : undefined);
  }
  // The city outside steps back.
  const wall = campus.boundary.polygon;
  if (wall) {
    c.beginPath();
    c.rect(0, 0, canvas.width, canvas.height);
    trace(c, wall);
    c.fillStyle = '#120b24b8';
    c.fill('evenodd');
    shape(c, wall, undefined, '#fff7ea99', 2.5);
  }
  for (const b of blocks) shape(c, b.plan, '#c8502f', LINE, 3);
}

/** The floor one stands on: the outline of the block, its rooms, the car park. */
function drawFloor(
  canvas: HTMLCanvasElement,
  plan: readonly Vec2[],
  floor: FloorLayout | undefined,
) {
  const at = plan.map(px),
    xs = at.map((p) => p[0]),
    ys = at.map((p) => p[1]),
    left = Math.floor(Math.min(...xs)) - 4,
    top = Math.floor(Math.min(...ys)) - 4;
  canvas.width = Math.ceil(Math.max(...xs)) + 4 - left;
  canvas.height = Math.ceil(Math.max(...ys)) + 4 - top;
  canvas.style.left = `${left}px`;
  canvas.style.top = `${top}px`;
  const c = canvas.getContext('2d');
  if (!c) return;
  c.lineJoin = 'round';
  c.translate(-left, -top);
  shape(c, plan, '#7c3345');
  for (const room of floor?.rooms ?? [])
    shape(
      c,
      room.polygon,
      room.kind === 'parking' ? AREA.parking : undefined,
      '#fff7ea73',
      1.5,
    );
  shape(c, plan, undefined, LINE, 4);
}

/** Where the player is and looks, on foot or at the wheel. */
const here: { x: number; y: number; z: number; yaw: number } = {
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
};
function findPlayer(): boolean {
  const seat = driver.seat;
  if (seat && !seat.walks) {
    here.x = seat.at[0];
    here.y = seat.at[1];
    here.z = seat.at[2];
    here.yaw = seat.yaw;
    return true;
  }
  const player = physicsRef.current?.player;
  if (!player) return false;
  const feet = player.feet();
  here.x = feet[0];
  here.y = feet[1];
  here.z = feet[2];
  here.yaw = player.yaw();
  return true;
}

function useShown(small: boolean): boolean {
  const wanted = useAppStore((s) => s.settings.miniMap ?? true);
  const covered = useAppStore((s) => s.overlay !== null);
  const ready = usePlayerStore((s) => s.ready);
  const free = usePlayerStore((s) => s.mode === 'free');
  const camera = useCameraStore((s) => s.up);
  const group = useGroupPhotoStore(
    (s) => s.phase !== 'waiting' && s.phase !== 'bye',
  );
  const quiet = useFaithStore((s) => s.quiet);
  const film = useTutorialStore((s) => s.open !== undefined);
  return useMiniGameStore((s) =>
    mapShown({
      wanted,
      ready,
      covered,
      picture: camera || group,
      free,
      quiet,
      film,
      small,
      game: s.active && {
        moves: s.active.freeMovement,
        ownsCamera: s.active.ownsCamera,
        waits: Boolean(s.card) || s.menu,
        hud: s.hud,
      },
    }),
  );
}

/** Where the task or "Show the way" leads; a game has goals of its own. */
function useGoals(): readonly Vec2[] {
  const rev = useTaskStore((s) => s.rev);
  const engine = useTaskStore((s) => s.engine);
  const led = useGuideStore((s) => s.goal?.position);
  const playing = useMiniGameStore((s) => Boolean(s.active));
  return useMemo(
    () =>
      playing
        ? []
        : onePin([
            ...mapGoals(loadedCampus.campus, engine.hint()?.places ?? []),
            ...(led ? [[led[0], led[2]] as Vec2] : []),
          ]),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `rev` says that the engine has changed inside
    [rev, engine, led, playing],
  );
}

/** The small map in the lower left corner. */
export default function MiniMap() {
  const goals = useGoals();
  const blocks = useMemo(() => mapBlocks(loadedCampus.campus), []);
  const { buildingId, floorId, spaceId } = useWorldStore((s) => s.location);
  const inside = blocks.find((b) => b.id === buildingId);
  const floor = useMemo(
    () =>
      interiorLayouts(loadedCampus.campus)
        .find((l) => l.buildingId === buildingId)
        ?.floors.find((f) => f.floorId === floorId),
    [buildingId, floorId],
  );
  // In a small room one sees every wall: the map would only cover the picture.
  const small = useMemo(() => {
    const room = floor?.rooms.find((r) => r.spaceId === spaceId);
    return Boolean(room && !room.open && areaOf(room.polygon) < SMALL_ROOM);
  }, [floor, spaceId]);
  const shown = useShown(small);
  const hunt = useHudStore((s) => s.hunt);
  // A fight is loud: somebody notices, before anybody comes.
  const fights = useFightStore((s) => s.on);
  const level = hunt?.level ?? (fights ? 'seen' : undefined);

  const glass = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const land = useRef<HTMLCanvasElement>(null);
  const storey = useRef<HTMLCanvasElement>(null);
  const drawn = useRef(false);
  const north = useRef<HTMLElement>(null);
  const car = useRef<HTMLElement>(null);
  const way = useRef<SVGPolylineElement>(null);
  const far = useRef<HTMLSpanElement>(null);
  const letters = useRef<(HTMLElement | null)[]>([]);
  const pins = useRef<(HTMLElement | null)[]>([]);
  /** Lives on while the map is hidden. */
  const last = useRef({
    yaw: 0,
    reach: REACH.foot as number,
    speed: 0,
    x: NaN,
    z: NaN,
    parked: undefined as Vec3 | undefined,
  });

  // The neighbours in the corner make room: see corner.css.
  useLayoutEffect(() => {
    document.documentElement.classList.toggle('has-map', shown);
    return () => document.documentElement.classList.remove('has-map');
  }, [shown]);

  // Once, when it is first seen.
  useEffect(() => {
    if (!shown || drawn.current) return;
    drawn.current = true;
    drawCampus(land.current!, blocks);
  }, [shown, blocks]);
  useEffect(() => {
    if (inside) drawFloor(storey.current!, inside.plan, floor);
  }, [inside, floor]);

  useEffect(() => {
    if (!shown) return;
    const state = last.current;
    let box = boxOf(1, 1);
    const measure = () => {
      const style = getComputedStyle(glass.current!);
      box = boxOf(parseFloat(style.width) || 1, parseFloat(style.height) || 1);
    };
    measure();
    window.addEventListener('resize', measure);
    const from: [number, number] = [0, 0];
    const put = (
      mark: HTMLElement | null | undefined,
      at: Readonly<Vec2>,
      rim: number,
      stays: boolean,
    ) => {
      if (!mark) return;
      const p = onMap(at, from, state.yaw, state.reach, box, rim);
      mark.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`;
      mark.classList.toggle('is-far', p.far);
      mark.style.visibility = p.far && !stays ? 'hidden' : '';
    };
    const friends = new FriendDots(glass.current!);
    const goal = goals[0];
    const feet: [number, number, number] = [0, 0, 0],
      to: [number, number, number] = [0, 0, 0];
    let found: Point[] | undefined,
      sought = -Infinity,
      laidX = NaN,
      laidZ = NaN,
      said = '';
    const line = way.current,
      label = far.current;
    if (line) line.setAttribute('points', '');
    if (label) label.textContent = '';
    /** The rose line to the goal and the metres that are left. */
    const lead = (now: number) => {
      if (!goal || !line || !label) return;
      if (now - sought > LOOK_WAY * 1000) {
        sought = now;
        feet[0] = here.x;
        feet[1] = here.y;
        feet[2] = here.z;
        to[0] = goal[0];
        to[1] = here.y;
        to[2] = goal[1];
        found = walkRef.find?.(feet, to);
        laidX = NaN;
      }
      if (Math.hypot(here.x - laidX, here.z - laidZ) < LAY) return;
      laidX = here.x;
      laidZ = here.z;
      line.setAttribute('points', routeOnSheet(found, from, goal, corner));
      line.classList.toggle('is-straight', !found);
      feet[0] = here.x;
      feet[1] = here.y;
      feet[2] = here.z;
      const metres =
        found && found.length > 1
          ? metresLeft(found, feet)
          : Math.hypot(goal[0] - here.x, goal[1] - here.z);
      const text = metresText(metres);
      if (text !== said) {
        said = text;
        label.textContent = text;
      }
    };
    let frame = 0,
      before = 0,
      looked = 0;
    const move = (now: number) => {
      frame = requestAnimationFrame(move);
      const dt = (now - before) / 1000;
      if (dt < EVERY) return;
      const first = before === 0;
      before = now;
      if (!findPlayer()) return;
      from[0] = here.x;
      from[1] = here.z;
      const seat = driver.seat;
      const riding = Boolean(seat && !seat.walks);
      state.yaw = unwound(here.yaw, state.yaw);
      // How fast one is: a jump from place to place is no speed.
      const step = Math.hypot(here.x - state.x, here.z - state.z);
      state.x = here.x;
      state.z = here.z;
      const slow = Math.min(dt, 0.25);
      if (Number.isFinite(step) && step < 12)
        state.speed = speedAfter(state.speed, step / dt, slow);
      const wanted = reachFor(riding, state.speed);
      state.reach = first ? wanted : reachAfter(state.reach, wanted, slow);
      if (seat && riding) {
        state.parked ??= [0, 0, 0];
        for (let i = 0; i < 3; i += 1) state.parked[i] = seat.at[i]!;
      } else if (state.parked && now - looked > LOOK * 1000) {
        // It may be back at its place, or gone with a game.
        looked = now;
        if (!nearest(state.parked, 3)) state.parked = undefined;
      }

      sheet.current!.style.transform = sheetTransform(
        from,
        corner,
        state.yaw,
        state.reach,
        box.up,
      );
      FAR_NORTH[0] = here.x;
      FAR_NORTH[1] = here.z - 1e5;
      put(north.current, FAR_NORTH, 10, true);
      blocks.forEach((b, i) => put(letters.current[i], b.middle, 11, false));
      goals.forEach((g, i) => put(pins.current[i], g, 8, true));
      const dot = car.current!;
      dot.hidden = !state.parked || riding;
      if (!dot.hidden) put(dot, [state.parked![0], state.parked![2]], 8, true);
      friends.show(mapFriends.read?.() ?? NOBODY, here.y, put);
      lead(now);
    };
    frame = requestAnimationFrame(move);
    return () => {
      cancelAnimationFrame(frame);
      friends.clear();
      window.removeEventListener('resize', measure);
    };
  }, [shown, goals, blocks]);

  const below = (floor?.level ?? 0) < 0;
  const area = hunt?.area;
  return (
    <div
      className={`mini-map${inside ? ' is-inside' : ''}${below ? ' is-below' : ''}`}
      hidden={!shown}
      data-testid="mini-map"
      data-goals={goals.length}
      data-hunt={level}
      style={{ ['--mark' as string]: MARK_AT }}
      aria-hidden
    >
      <div className="mini-map__glass" ref={glass}>
        <div className="mini-map__sheet" ref={sheet}>
          <canvas className="mini-map__land" ref={land} />
          <canvas className="mini-map__floor" ref={storey} />
          {area && (
            <i
              className="mini-map__search"
              style={{
                left: (area.x - area.r - corner[0]) * DRAWN,
                top: (area.z - area.r - corner[1]) * DRAWN,
                width: area.r * 2 * DRAWN,
                height: area.r * 2 * DRAWN,
              }}
            />
          )}
          <svg className="mini-map__route" aria-hidden>
            <polyline ref={way} />
          </svg>
        </div>
        {blocks.map((b, i) => (
          <b
            key={b.id}
            className="mini-map__letter"
            data-here={b === inside || undefined}
            ref={(el) => {
              letters.current[i] = el;
            }}
          >
            {signLetter(b.id)}
          </b>
        ))}
        <i className="mini-map__car" ref={car} hidden />
        {goals.map((g, i) => (
          <i
            key={g.join()}
            className="mini-map__goal"
            ref={(el) => {
              pins.current[i] = el;
            }}
          />
        ))}
        <b className="mini-map__north" ref={north}>
          N
        </b>
        <svg className="mini-map__you" viewBox="-10 -10 20 20">
          <path d="M0 -8.500 L6.500 7 L0 3.500 L-6.500 7 Z" />
        </svg>
      </div>
      <span className="mini-map__far" hidden={goals.length === 0}>
        <i />
        <span ref={far} />
      </span>
      {inside && floorId && <span className="mini-map__storey">{floorId}</span>}
      <i className="mini-map__alarm" />
    </div>
  );
}

const NOBODY = [] as const;
/** A place far in the north, for the N at the edge. */
const FAR_NORTH: [number, number] = [0, 0];
