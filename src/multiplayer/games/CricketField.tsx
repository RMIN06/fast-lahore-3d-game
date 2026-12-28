import { useEffect, useRef, useState } from 'react';
import type { PointerEvent, SyntheticEvent } from 'react';
import { fixedMen, RULES } from '../../minigames/cricket/fields';
import '../../minigames/sports/tv.css';
import { useAppStore } from '../../state/app-store';
import { useMiniGameStore } from '../../state/minigame-store';
import { keepsKey } from '../../ui/arrow-focus';
import { useRoomStore } from '../store';
import { useFreeMouse } from '../ui/mouse';
import {
  byRole,
  closeField,
  GROUND,
  nearestAllowed,
  placeFault,
  placeText,
  ROLE_WORDS,
  rolesToAsk,
  underPointer,
  useCricketField,
  VIEW,
  walkOnMap,
} from './cricket-field';
import type { At, Role } from './cricket-field';
import './cricket-field.css';

// Beside the match: the ground from above, on which everybody sets his own
// place, and the short list of who does what. Look and rules are those of the
// field editor of the game for one (minigames/cricket/field-editor.ts). Only
// wishes are written here, and that the player has closed it; the match answers
// through the store.

/** Metres in a second on the map, and with Shift. */
const WALK = 9,
  FAST = 24;
/** So near to the wished place he has arrived (m). */
const THERE = 1;
/** A choice can be seen for so long before the list goes (ms). */
const SEEN_MS = 450;
/** He does not go where he was sent: the ring is taken away (ms). */
const IDLE_MS = 2500;
/** The words under the map follow a moving ring this often (ms). */
const WORDS_MS = 200;
/** Longest name on the map. */
const NAME = 11;

const ARROWS: Record<string, At> = {
  ArrowUp: [1, 0],
  ArrowDown: [-1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};
const digit = (e: KeyboardEvent) =>
  Number(/^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1] ?? 0);

/** A click here is no ball, no stroke and no way back into the game. */
const mine = (e: SyntheticEvent) => e.stopPropagation();
const card = { onMouseDown: mine, onMouseUp: mine, onClick: mine };

/** The pause menu lies over the match: the keys are its own then. */
const covered = () =>
  Boolean(useAppStore.getState().overlay ?? useMiniGameStore.getState().menu);

/** Keys that belong to the card alone; `take` says which. */
function useKeys(take: (e: KeyboardEvent) => boolean) {
  const now = useRef(take);
  useEffect(() => {
    now.current = take;
  });
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.altKey || e.metaKey || keepsKey(e)) return;
      if (covered() || !now.current(e)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);
}

interface Arrows {
  /** Where the walk begins; undefined: he has nowhere to go. */
  from: At | undefined;
  moved: (to: At) => void;
  done: (to: At) => void;
}
/** Held arrow keys walk over the map, with Shift faster. */
function useArrows(arrows: Arrows) {
  const now = useRef(arrows);
  useEffect(() => {
    now.current = arrows;
  });
  useEffect(() => {
    const keys = new Set<string>();
    let at: At = [0, 0],
      fast = false,
      last = 0,
      frame = 0;
    const step = (time: number) => {
      const dt = Math.min(0.1, Math.max(0, time - last) / 1000);
      last = time;
      let up = 0,
        right = 0;
      for (const k of keys) {
        up += ARROWS[k]![0];
        right += ARROWS[k]![1];
      }
      at = walkOnMap(at, up, right, (fast ? FAST : WALK) * dt);
      now.current.moved(at);
      frame = requestAnimationFrame(step);
    };
    const press = (e: KeyboardEvent) => {
      fast = e.shiftKey;
      if (!(e.code in ARROWS) || covered() || keepsKey(e)) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      const { from } = now.current;
      if (e.repeat || !from) return;
      if (!keys.size) {
        at = from;
        last = performance.now();
        frame = requestAnimationFrame(step);
      }
      keys.add(e.code);
    };
    const stop = () => {
      if (!keys.size) return;
      keys.clear();
      cancelAnimationFrame(frame);
      now.current.done(at);
    };
    const release = (e: KeyboardEvent) => {
      fast = e.shiftKey;
      if (keys.size === 1 && keys.has(e.code)) stop();
      else keys.delete(e.code);
    };
    window.addEventListener('keydown', press, true);
    window.addEventListener('keyup', release, true);
    window.addEventListener('blur', stop);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', press, true);
      window.removeEventListener('keyup', release, true);
      window.removeEventListener('blur', stop);
    };
  }, []);
}

/** Up is towards the bowler, as he sees the ground before the ball. */
const across = (z: number) => (-z).toFixed(2);
const down = (x: number) => x.toFixed(2);
const LINE = GROUND.edge.map((p) => `${across(p[1])},${down(p[0])}`).join(' ');
const FIXED: readonly { name: string; at: At }[] = [
  { name: 'Batter', at: [GROUND.crease, 0] },
  { name: 'Keeper', at: fixedMen(GROUND)[0]!.at[0]! },
  { name: 'Bowler', at: fixedMen(GROUND)[1]!.at[0]! },
];
const apart = (a: At, b: At) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** What never changes: grass, pitch, the ring, and where nobody may stand. */
function Ground() {
  const { half, crease } = GROUND;
  const bat = { cx: 0, cy: down(crease) };
  return (
    <>
      <clipPath id="friends-field-edge">
        <polygon points={LINE} />
      </clipPath>
      <polygon points={LINE} className="is-grass" />
      <g clipPath="url(#friends-field-edge)">
        <circle {...bat} r={RULES.deep} className="is-near" />
        <rect
          x={-RULES.lane}
          y={-half - RULES.run}
          width={RULES.lane * 2}
          height={half * 2 + RULES.run}
          className="is-shut"
        />
        <circle {...bat} r={RULES.bat} className="is-shut" />
        <rect
          x={-1.4}
          y={-half}
          width={2.8}
          height={half * 2}
          className="is-pitch"
        />
      </g>
      <polygon points={LINE} className="is-edge" />
    </>
  );
}

function FieldMap() {
  const { places, layouts, layout, roles, wantLayout } = useCricketField();
  useFreeMouse();
  const own = places.find((p) => p.mine);
  const role = roles.find((r) => r.id === own?.id)?.role;
  /** Bowler and keeper have their place already. */
  const moves = own && (role === undefined || role === 'field');
  const others = places.filter((p) => !p.mine).map((p): At => [p.x, p.z]);
  /** Where he shall go; he may still be on his way. */
  const [aim, setAim] = useState<At>();
  const at: At | undefined = own && [own.x, own.z];
  const goal = moves && aim && at && apart(aim, at) > THERE ? aim : undefined;

  // The ring moves in every picture without React; the words follow now and then.
  const ring = useRef<SVGCircleElement>(null),
    way = useRef<SVGLineElement>(null);
  const told = useRef(0);
  const show = (to: At) => {
    const [cx, cy] = [across(to[1]), down(to[0])];
    ring.current?.setAttribute('cx', cx);
    ring.current?.setAttribute('cy', cy);
    way.current?.setAttribute('x2', cx);
    way.current?.setAttribute('y2', cy);
    const now = performance.now();
    if (ring.current && now - told.current < WORDS_MS) return;
    told.current = now;
    setAim(to);
  };

  const want = ([x, z]: At) => {
    const to = nearestAllowed(x, z, others);
    setAim([to.x, to.z]);
    useCricketField.setState({ wantPlace: to });
  };
  const take = (i: number) => {
    const next = layouts[i];
    if (!next) return false;
    setAim(undefined);
    useCricketField.setState({ wantLayout: next.id });
    return true;
  };

  // Held arrows move the ring; when they are let go he is sent there.
  const [walking, setWalking] = useState(false);
  useArrows({
    from: moves ? (goal ?? at) : undefined,
    moved: (to) => {
      setWalking(true);
      show(to);
    },
    done: (to) => {
      setWalking(false);
      want(to);
    },
  });
  useKeys((e) => {
    if (e.code === 'Escape') {
      closeField();
      return true;
    }
    const n = digit(e);
    return n > 0 && n <= layouts.length && (e.repeat || take(n - 1));
  });

  // The ring goes when he is there, or when the match does not send him.
  if (aim && !goal && !walking) setAim(undefined);
  const [x, z] = at ?? [];
  useEffect(() => {
    if (!aim || walking) return;
    const timer = window.setTimeout(() => setAim(undefined), IDLE_MS);
    return () => window.clearTimeout(timer);
  }, [aim, walking, x, z]);

  const drag = useRef(false);
  const under = (e: PointerEvent<SVGSVGElement>) =>
    underPointer(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
  const point = (e: PointerEvent<SVGSVGElement>) => {
    const to = nearestAllowed(...under(e), others);
    show([to.x, to.z]);
  };

  const shown = goal ?? at;
  const fault = goal && placeFault(goal[0], goal[1], others);
  const active = wantLayout ?? layout;
  return (
    <section
      className="friends-field__card"
      aria-label="The field"
      data-testid="friends-field-map"
      {...card}
    >
      <h2>{moves ? 'Your place' : 'The field'}</h2>
      <svg
        className="friends-field__map"
        data-testid="friends-field-plan"
        viewBox={`${VIEW.left} ${VIEW.top} ${VIEW.width} ${VIEW.height}`}
        data-moves={Boolean(moves)}
        onPointerDown={(e) => {
          if (e.button !== 0 || !moves) return;
          drag.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          point(e);
        }}
        onPointerMove={(e) => drag.current && point(e)}
        onPointerUp={(e) => {
          if (!drag.current) return;
          drag.current = false;
          want(under(e));
        }}
        onPointerCancel={() => {
          drag.current = false;
          setAim(undefined);
        }}
      >
        <Ground />
        {FIXED.filter(
          (f) => !places.some((p) => apart([p.x, p.z], f.at) < RULES.apart),
        ).map((f) => (
          <g
            key={f.name}
            transform={`translate(${across(f.at[1])} ${down(f.at[0])})`}
          >
            <circle r={0.9} className="is-fixed" />
            <text x={1.8} y={0.9} className="is-small">
              {f.name}
            </text>
          </g>
        ))}
        {goal && at && (
          <line
            ref={way}
            x1={across(at[1])}
            y1={down(at[0])}
            x2={across(goal[1])}
            y2={down(goal[0])}
            className="is-way"
          />
        )}
        {[...places]
          .sort((a, b) => Number(a.mine) - Number(b.mine))
          .map((p) => {
            // The name goes to the side where nobody stands.
            const above = places.some(
              (o) =>
                o !== p &&
                Math.abs(o.z - p.z) < 12 &&
                o.x > p.x &&
                o.x - p.x < 6,
            );
            return (
              <g
                key={p.id}
                className={p.mine ? 'is-mine' : p.bot ? 'is-bot' : 'is-friend'}
                transform={`translate(${across(p.z)} ${down(p.x)})`}
                data-testid={`friends-field-dot-${p.id}`}
              >
                <circle r={p.mine ? 1.9 : p.bot ? 1.1 : 1.5} />
                <text y={above ? -2.6 : 4.6}>
                  {p.mine ? 'You' : short(p.name)}
                </text>
              </g>
            );
          })}
        {goal && (
          <circle
            ref={ring}
            cx={across(goal[1])}
            cy={down(goal[0])}
            r={2.2}
            className={`is-goal ${fault ? 'is-bad' : ''}`}
          />
        )}
      </svg>
      {moves && shown && (
        <p
          className={`friends-field__word ${fault ? 'is-bad' : ''}`}
          role="status"
        >
          {fault ?? placeText(...shown)}
        </p>
      )}
      {layouts.length > 0 && (
        <div className="friends-field__layouts">
          {layouts.map((l, i) => (
            <button
              key={l.id}
              type="button"
              tabIndex={-1}
              aria-pressed={l.id === active}
              onClick={() => take(i)}
            >
              {i < 9 && <kbd>{i + 1}</kbd>}
              {l.name}
            </button>
          ))}
        </div>
      )}
      <p className="friends-field__help">
        {moves && (
          <>
            <kbd>Click</kbd> or <kbd>Arrows</kbd> move
          </>
        )}{' '}
        <kbd>Esc</kbd> close
      </p>
    </section>
  );
}
const short = (name: string) =>
  name.length > NAME ? `${name.slice(0, NAME - 1)}…` : name;

function Roles() {
  const { roles, free, mayDecide } = useCricketField();
  const you = useRoomStore((s) => s.you);
  useFreeMouse();
  const list = byRole(roles);
  const [picked, setPicked] = useState<string>();
  const [chosen, setChosen] = useState<Role>();
  const who =
    (mayDecide && list.find((r) => r.id === picked)) ||
    list.find((r) => r.id === you) ||
    (mayDecide ? list[0] : undefined);
  // The computer runs and keeps wicket whenever no friend does.
  const bot = who?.id.startsWith('bot-');
  const asks = who
    ? rolesToAsk(
        bot ? free.filter((r) => r === 'bat' || r === 'bowl') : free,
        who.role,
      )
    : [];

  useEffect(() => {
    if (!chosen) return;
    const timer = window.setTimeout(closeField, SEEN_MS);
    return () => window.clearTimeout(timer);
  }, [chosen]);
  const ask = (role: Role | undefined) => {
    if (!who || !role || chosen) return;
    setChosen(role);
    useCricketField.setState({ wantRole: { id: who.id, role } });
  };
  useKeys((e) => {
    if (e.code === 'Escape') {
      closeField();
      return true;
    }
    if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
      if (!mayDecide || !who) return false;
      const step = e.code === 'ArrowDown' ? 1 : list.length - 1;
      if (!chosen)
        setPicked(list[(list.indexOf(who) + step) % list.length]!.id);
      return true;
    }
    const n = digit(e);
    if (!n || n > asks.length) return false;
    if (!e.repeat) ask(asks[n - 1]);
    return true;
  });

  const self = who?.id === you;
  return (
    <section
      className="friends-field__card is-roles"
      aria-label="Who does what"
      data-testid="friends-field-roles"
      {...card}
    >
      <h2>Who does what</h2>
      <ul>
        {list.map((r) => {
          const row = (
            <>
              <b>{r.id === you ? 'You' : r.name}</b>
              <span>
                {r.id === you
                  ? ROLE_WORDS[r.role].ask.toLowerCase()
                  : ROLE_WORDS[r.role].does}
              </span>
            </>
          );
          return (
            <li key={r.id} data-you={r.id === you}>
              {mayDecide ? (
                <button
                  type="button"
                  tabIndex={-1}
                  aria-pressed={r === who}
                  onClick={() => setPicked(r.id)}
                >
                  {row}
                </button>
              ) : (
                <div>{row}</div>
              )}
            </li>
          );
        })}
      </ul>
      {who && (
        <>
          <p className="friends-field__lead">
            {!asks.length
              ? 'No other role is free now.'
              : self
                ? 'I want to:'
                : `${who.name} will:`}
          </p>
          <div className="friends-field__layouts">
            {asks.map((r, i) => (
              <button
                key={r}
                type="button"
                tabIndex={-1}
                aria-pressed={r === chosen}
                onClick={() => ask(r)}
              >
                <kbd>{i + 1}</kbd>
                {ROLE_WORDS[r].ask}
              </button>
            ))}
          </div>
        </>
      )}
      <p className="friends-field__help">
        {mayDecide && (
          <>
            <kbd>↑ ↓</kbd> choose a player
          </>
        )}{' '}
        <kbd>Esc</kbd> close
      </p>
    </section>
  );
}

/** The field map or the list of roles, while the match has one of them open. */
export default function CricketField() {
  const open = useCricketField((s) => s.open);
  if (!open) return null;
  return (
    <div className="tv friends-field">
      {open === 'map' ? <FieldMap /> : <Roles />}
    </div>
  );
}
