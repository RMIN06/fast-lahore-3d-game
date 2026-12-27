import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import groundJson from '../../data/details/ground.json';
import { nearest } from '../driving/api';
import { driver } from '../driving/hook';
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
import { mapBlocks, mapGoals } from './map-model';
import type { MapBlock } from './map-model';
import {
  DRAWN,
  mapShown,
  northOn,
  onDial,
  REACH,
  reachAfter,
  sheetTransform,
  unwound,
} from './minimap-model';
import './minimap.css';

// The round map in the upper right corner: an enamel dial with a brass rim. The
// campus is drawn once into a picture; after that the picture only moves, by CSS,
// twenty times a second. Nothing here is drawn by the 3D engine.
// Who is where, and when people pray, is never on it.

const GROUND = groundJson as GroundMap;
/** Seconds between two moves; the CSS glides over the gap. */
const EVERY = 0.048;
/** Seconds between two looks whether the car last driven still stands there. */
const LOOK = 1;

/** Paving, lawn and plants, in the order of the ground data (red, green, blue). */
const SOIL = [
  [125, 129, 178],
  [46, 158, 122],
  [24, 112, 98],
] as const;
const AREA: Record<string, string> = {
  path: '#f0a58c',
  parking: '#666bab',
  court: '#1cb3ad',
  ground: '#5cb870',
  cafe: '#ffc05e',
  shop: '#ffc05e',
  water_feature: '#4fd8ff',
};
const LINE = '#f3eee4';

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
    c.fillStyle = '#141c56a6';
    c.fill('evenodd');
    shape(c, wall, undefined, '#f3eee499', 2.5);
  }
  for (const b of blocks) shape(c, b.plan, '#d1503d', LINE, 3);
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
  shape(c, plan, '#8f3345');
  for (const room of floor?.rooms ?? [])
    shape(
      c,
      room.polygon,
      room.kind === 'parking' ? AREA.parking : undefined,
      '#f3eee473',
      1.5,
    );
  shape(c, plan, undefined, LINE, 4);
}

/** Where the player is and looks, on foot or at the wheel. */
const here: { x: number; z: number; yaw: number } = { x: 0, z: 0, yaw: 0 };
function findPlayer(): boolean {
  const seat = driver.seat;
  if (seat && !seat.walks) {
    here.x = seat.at[0];
    here.z = seat.at[2];
    here.yaw = seat.yaw;
    return true;
  }
  const player = physicsRef.current?.player;
  if (!player) return false;
  const feet = player.feet();
  here.x = feet[0];
  here.z = feet[2];
  here.yaw = player.yaw();
  return true;
}

function useShown(): boolean {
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
        : [
            ...mapGoals(loadedCampus.campus, engine.hint()?.places ?? []),
            ...(led ? [[led[0], led[2]] as Vec2] : []),
          ],
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `rev` says that the engine has changed inside
    [rev, engine, led, playing],
  );
}

/** The mini-map in the upper right corner. */
export default function MiniMap() {
  const shown = useShown();
  const goals = useGoals();
  const blocks = useMemo(() => mapBlocks(loadedCampus.campus), []);
  const { buildingId, floorId } = useWorldStore((s) => s.location);
  const inside = blocks.find((b) => b.id === buildingId);
  const floor = useMemo(
    () =>
      interiorLayouts(loadedCampus.campus)
        .find((l) => l.buildingId === buildingId)
        ?.floors.find((f) => f.floorId === floorId),
    [buildingId, floorId],
  );

  const glass = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const land = useRef<HTMLCanvasElement>(null);
  const storey = useRef<HTMLCanvasElement>(null);
  const drawn = useRef(false);
  const north = useRef<HTMLElement>(null);
  const car = useRef<HTMLElement>(null);
  const letters = useRef<(HTMLElement | null)[]>([]);
  const pins = useRef<(HTMLElement | null)[]>([]);
  /** Lives on while the map is hidden. */
  const last = useRef({
    yaw: 0,
    reach: REACH.foot as number,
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
    let radius = 1;
    const measure = () => {
      radius = parseFloat(getComputedStyle(glass.current!).width) / 2 || 1;
    };
    measure();
    window.addEventListener('resize', measure);
    const put = (
      mark: HTMLElement | null | undefined,
      at: Readonly<Vec2>,
      rim: number,
      stays: boolean,
    ) => {
      if (!mark) return;
      const p = onDial(
        at,
        [here.x, here.z],
        state.yaw,
        state.reach,
        radius,
        rim,
      );
      mark.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`;
      mark.classList.toggle('is-far', p.far);
      mark.style.visibility = p.far && !stays ? 'hidden' : '';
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
      const seat = driver.seat;
      const riding = Boolean(seat && !seat.walks);
      state.yaw = unwound(here.yaw, state.yaw);
      const wanted = riding ? REACH.car : REACH.foot;
      state.reach = first
        ? wanted
        : reachAfter(state.reach, wanted, Math.min(dt, 0.25));
      if (seat && riding) {
        state.parked ??= [0, 0, 0];
        for (let i = 0; i < 3; i += 1) state.parked[i] = seat.at[i]!;
      } else if (state.parked && now - looked > LOOK * 1000) {
        // It may be back at its place, or gone with a game.
        looked = now;
        if (!nearest(state.parked, 3)) state.parked = undefined;
      }

      sheet.current!.style.transform = sheetTransform(
        [here.x, here.z],
        corner,
        state.yaw,
        state.reach,
        radius,
      );
      const [nx, ny] = northOn(state.yaw, radius - 9);
      north.current!.style.transform = `translate(${nx.toFixed(1)}px,${ny.toFixed(1)}px)`;
      blocks.forEach((b, i) =>
        put(letters.current[i], b.middle, radius - 9, false),
      );
      goals.forEach((g, i) => put(pins.current[i], g, radius - 5, true));
      const dot = car.current!;
      dot.hidden = !state.parked || riding;
      if (!dot.hidden)
        put(dot, [state.parked![0], state.parked![2]], radius - 5, true);
    };
    frame = requestAnimationFrame(move);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', measure);
    };
  }, [shown, goals, blocks]);

  const below = (floor?.level ?? 0) < 0;
  return (
    <div
      className={`mini-map${inside ? ' is-inside' : ''}${below ? ' is-below' : ''}`}
      hidden={!shown}
      data-testid="mini-map"
      data-goals={goals.length}
      aria-hidden
    >
      <div className="mini-map__glass" ref={glass}>
        <div className="mini-map__sheet" ref={sheet}>
          <canvas className="mini-map__land" ref={land} />
          <canvas className="mini-map__floor" ref={storey} />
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
      </div>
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
      {inside && floorId && <span className="mini-map__storey">{floorId}</span>}
    </div>
  );
}
