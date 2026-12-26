import { useMemo } from 'react';
import { signLetter } from '../world/signs';
import { loadedCampus } from '../world/campus';
import { centroid } from '../systems/geometry-utils';
import { usePlayerStore } from '../state/player-store';
import { useTaskStore } from '../state/task-store';
import { useExtrasStore } from '../state/extras-store';
import { useGuideStore } from '../state/guide-store';
import type { Campus, Vec2 } from '../types/campus';
import { mapBlocks, mapFrame, mapGoals } from './map-model';
import { plainNames } from './plain-names';

const AREA_FILL: Record<string, string> = {
  lawn: '#5f8a4a',
  ground: '#6f9a55',
  court: '#2f7a6a',
  parking: '#7d8291',
  path: '#c9a691',
  cafe: '#e0b070',
  shop: '#e0b070',
  masjid: '#e9e2d6',
  prayer: '#a98f6d',
  water_feature: '#2f56c8',
};
const points = (polygon: Vec2[]) => polygon.map((p) => p.join(',')).join(' ');
/** The same warm brick, brighter where the wall faces the viewer. */
const wallFill = (facing: number) =>
  `rgb(${[96, 44, 34].map((c, i) => Math.round(c + facing * [66, 34, 26][i]!)).join(' ')})`;
const lift = ([x, z]: Vec2, by: number): Vec2 => [x, z - by];
/** Paths explain themselves, and the fountains have no name yet. */
const UNNAMED = new Set(['path', 'water_feature']);

/** A place name, on two lines when it is wider than the place. */
type Area = Campus['areas'][number] & { polygon: Vec2[] };
function AreaName({ area }: { area: Area }) {
  const size = 5.2;
  const [cx, cz] = centroid(area.polygon);
  const words = plainNames(area.label).split(' ');
  const xs = area.polygon.map((p) => p[0]);
  const wide = Math.max(...xs) - Math.min(...xs);
  // Small stalls are named beside their spot instead of on it.
  const side = area.kind === 'shop' || area.kind === 'cafe';
  // The stall at Gate-5 stands west of the gate, where its name is free of the marks.
  const left =
    side &&
    loadedCampus.campus.gates.some(
      ({ position: at }) =>
        at && cx < at[0] && Math.hypot(at[0] - cx, at[1] - cz) < 12,
    );
  // Of two stalls side by side, the second is named below the first.
  const areas = loadedCampus.campus.areas;
  const above = !side
    ? 0
    : areas
        .slice(
          0,
          areas.findIndex((a) => a.id === area.id),
        )
        .filter((a) => {
          if (a.kind !== area.kind || !a.polygon) return false;
          const [x, z] = centroid(a.polygon);
          return Math.hypot(x - cx, z - cz) < 8;
        }).length;
  const lines =
    side || words.join(' ').length * size * 0.52 > wide - 2
      ? words
      : [words.join(' ')];
  return (
    <text
      className={side ? 'map-area map-area--side' : 'map-area'}
      fontSize={size}
      style={left ? { textAnchor: 'end' } : undefined}
    >
      {lines.map((line, i) => (
        <tspan
          key={line}
          x={left ? cx - 6 : side ? cx + 6 : cx}
          y={
            cz +
            (side ? 8 + above * 8 : 0) +
            (i - (lines.length - 1) / 2) * size * 1.05
          }
        >
          {line}
        </tspan>
      ))}
    </text>
  );
}

/** The parts that never change, so walking around only moves the marker. */
function usePlan() {
  return useMemo(() => {
    const { campus } = loadedCampus;
    const [left, top, width, height] = mapFrame(campus, 11);
    return { campus, blocks: mapBlocks(campus), left, top, width, height };
  }, []);
}

/** North-up campus map from campus data with the player's position (phone and M). */
export function CampusMap({ large = false }: { large?: boolean }) {
  const { campus, blocks, left, top, width, height } = usePlan();
  const position = usePlayerStore((s) => s.position);
  const yaw = usePlayerStore((s) => s.yaw);
  useTaskStore((s) => s.rev);
  const hint = useTaskStore((s) => s.engine).hint();
  const circles = useExtrasStore((s) => s.circles);
  const led = useGuideStore((s) => s.goal?.position); // "Show the way"
  const text = large ? 6.2 : 8.4;
  // A pin that would cover a block letter stands on top of its plate instead.
  const goals = [
    ...mapGoals(campus, hint?.places ?? []),
    ...(led ? [[led[0], led[2]] as const] : []),
  ].map(([gx, gz]) => {
    const under = blocks.find(
      ({ sign }) =>
        Math.abs(sign[0] - gx) < text * 1.5 &&
        sign[1] < gz + text &&
        sign[1] > gz - 15 - text,
    );
    return under ? [under.sign[0], under.sign[1] - text * 0.85] : [gx, gz];
  });
  const [x, , z] = position;

  const land = useMemo(
    () => (
      <>
        {campus.boundary.polygon && (
          <polygon
            className="map-ground"
            points={points(campus.boundary.polygon)}
          />
        )}
        {campus.areas.map((area) =>
          area.polygon ? (
            <polygon
              key={area.id}
              points={points(area.polygon)}
              fill={AREA_FILL[area.kind] ?? '#b59f86'}
            />
          ) : null,
        )}
        {/* The low sun stands in the south-west. */}
        {blocks.map((b) => (
          <polygon
            key={b.id}
            className="map-shadow"
            points={points(
              b.roof.map((p) => lift([p[0] + 7, p[1]], 2 - b.rise)),
            )}
          />
        ))}
        {blocks.map((b) => (
          <g key={b.id}>
            {b.walls.map((w, i) => {
              const [a, c] = [w.points[0]!, w.points[1]!];
              return (
                <g key={i}>
                  <polygon
                    points={points(w.points)}
                    fill={wallFill(w.facing)}
                  />
                  {/* A row of windows and the turquoise tile line. */}
                  <polyline
                    className="map-windows"
                    points={points([
                      lift(a, b.rise * 0.36),
                      lift(c, b.rise * 0.36),
                    ])}
                    strokeWidth={b.rise * 0.26}
                  />
                  <polyline
                    className="map-tiles"
                    points={points([
                      lift(a, b.rise * 0.68),
                      lift(c, b.rise * 0.68),
                    ])}
                  />
                </g>
              );
            })}
            <polygon className="map-roof" points={points(b.roof)} />
          </g>
        ))}
      </>
    ),
    [campus, blocks],
  );

  return (
    <svg
      className={large ? 'campus-map campus-map--large' : 'campus-map'}
      viewBox={`${left} ${top} ${width} ${height}`}
      role="img"
      aria-label="Campus map"
    >
      {land}
      {large &&
        campus.areas.map((area) =>
          area.polygon && !UNNAMED.has(area.kind) ? (
            <AreaName key={area.id} area={{ ...area, polygon: area.polygon }} />
          ) : null,
        )}
      <path
        className="map-view"
        d="M0 0 L-11 -20 A23 23 0 0 1 11 -20 Z"
        transform={`translate(${x} ${z}) rotate(${(-yaw * 180) / Math.PI})`}
      />
      {campus.gates.map((g) =>
        g.position ? (
          <g key={g.id} className="map-gate">
            <circle cx={g.position[0]} cy={g.position[1]} r={large ? 2.4 : 3} />
            <text
              x={g.position[0]}
              y={g.position[1] - (large ? 4 : 5)}
              fontSize={large ? 5.4 : 6.6}
            >
              {g.label}
            </text>
          </g>
        ) : null,
      )}
      {blocks.map((b) => {
        const letter = signLetter(b.id);
        const w = text * 1.9;
        return (
          <g key={b.id} className="map-sign">
            <rect
              x={b.sign[0] - w / 2}
              y={b.sign[1] - text * 0.85}
              width={w}
              height={text * 1.7}
              rx={text * 0.22}
            />
            <text x={b.sign[0]} y={b.sign[1]} fontSize={text * 1.15}>
              {letter}
            </text>
          </g>
        );
      })}
      {circles.map((c) => (
        <circle
          key={`${c.x}:${c.z}`}
          className="map-circle"
          data-testid="map-circle"
          cx={c.x}
          cy={c.z}
          r={c.r}
        />
      ))}
      {goals.map(([gx, gz]) => (
        <g
          key={`${gx}:${gz}`}
          className="map-goal"
          transform={`translate(${gx} ${gz})`}
        >
          <path d="M0 0 C-2 -4.500 -5 -6.500 -5 -10 a5 5 0 0 1 10 0 C5 -6.500 2 -4.500 0 0 Z" />
          <circle cy={-10} r={2} />
        </g>
      ))}
      <g
        data-testid="map-player"
        className="map-player"
        transform={`translate(${x} ${z})`}
      >
        <circle className="map-player__ring" r={5.5} />
        <circle r={3.6} />
      </g>
      <g
        className="map-north"
        transform={`translate(${left + width - 14} ${top + 18})`}
        aria-hidden
      >
        <path d="M0 -9 L4 4 L0 1.500 L-4 4 Z" />
        <text y={11} fontSize={7}>
          N
        </text>
      </g>
    </svg>
  );
}

/** Names beside the large map: which sign belongs to which department. */
export function MapLegend() {
  const looking = useExtrasStore((s) => s.circles.length > 0);
  const { campus } = loadedCampus;
  const blocks = campus.buildings
    .map((b) => ({ letter: signLetter(b.id), label: b.label }))
    .sort((a, b) => a.letter.localeCompare(b.letter));
  return (
    <div className="map-legend">
      <h2>Campus map</h2>
      <ul>
        {blocks.map((b) => (
          <li key={b.letter}>
            <b>{b.letter}</b> {b.label}
          </li>
        ))}
      </ul>
      <ul className="map-legend__marks">
        <li>
          <i className="mark mark--you" /> You, and where you look
        </li>
        <li>
          <i className="mark mark--goal" /> Your task
        </li>
        {looking && (
          <li>
            <i className="mark mark--look" /> Look around here
          </li>
        )}
        <li>
          <i className="mark mark--gate" /> Gate
        </li>
      </ul>
    </div>
  );
}
