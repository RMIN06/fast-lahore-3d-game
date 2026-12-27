import { useMemo } from 'react';
import { capsOf, crossCode } from './keys-parse';
import type { Cap, Caps, MousePart } from './keys-parse';
import './keys-bar.css';

// Keycaps and the drawn mouse, for every place that names a key: the bar of a
// game, the cards before it, a cue in the middle of it. `data-codes` lets
// keys-press.ts light them.

const FILL: Partial<Record<MousePart, string>> = {
  left: 'M12.2 2.2A10 10 0 0 0 3 12v3.6h9.2z',
  right: 'M13.8 2.2A10 10 0 0 1 23 12v3.6h-9.2z',
};
const MOVES: Record<MousePart, string | undefined> = {
  left: undefined,
  right: undefined,
  wheel: 'M34 8l5 6h-10zM34 28l5-6h-10z',
  move: 'M27 18l6-5v10zM43 18l-6-5v10zM35 9l4.5-5.5h-9zM35 27l4.5 5.5h-9z',
  drag: 'M29 18l6-5v10zM45 18l-6-5v10z',
  turn: 'M29 18l6-5v10zM45 18l-6-5v10z',
};
const PART: Record<MousePart, 'left' | 'right' | undefined> = {
  left: 'left',
  right: 'right',
  drag: 'left',
  turn: 'right',
  wheel: undefined,
  move: undefined,
};

function Mouse({ part, ...data }: { part: MousePart }) {
  const lit = PART[part],
    moves = MOVES[part];
  return (
    <svg
      {...data}
      className={`cap-mouse is-${part}`}
      viewBox={moves ? '0 0 47 37' : '0 0 26 37'}
      aria-hidden
    >
      <path
        className="cap-mouse__side"
        d="M13 4a10.5 10.5 0 0 1 10.5 10.5v10a10.5 10.5 0 0 1-21 0v-10A10.5 10.5 0 0 1 13 4z"
      />
      <g>
        <path
          className="cap-mouse__body"
          d="M13 1.5A10.5 10.5 0 0 1 23.5 12v10a10.5 10.5 0 0 1-21 0V12A10.5 10.5 0 0 1 13 1.5z"
        />
        {lit && <path className="cap-mouse__lit" d={FILL[lit]} />}
        <path className="cap-mouse__line" d="M2.8 15.6h20.4M13 1.8v13.8" />
        <rect
          className={part === 'wheel' ? 'cap-mouse__lit' : 'cap-mouse__wheel'}
          x="11.1"
          y="5.4"
          width="3.8"
          height="7.4"
          rx="1.9"
        />
      </g>
      {moves && <path className="cap-mouse__moves" d={moves} />}
    </svg>
  );
}

const WORDS: Record<MousePart, string> = {
  left: 'Left mouse button',
  right: 'Right mouse button',
  wheel: 'Mouse wheel',
  move: 'Mouse',
  drag: 'Drag with the left mouse button',
  turn: 'Drag with the right mouse button',
};

function One({ cap, up }: { cap: Cap; up: boolean }) {
  const codes = { [up ? 'data-up' : 'data-codes']: cap.codes.join(' ') };
  if (cap.kind === 'mouse')
    return (
      <span className="cap-hold" title={WORDS[cap.part]}>
        <Mouse part={cap.part} {...codes} />
      </span>
    );
  if (cap.kind === 'cross')
    return (
      <span className="cap-cross">
        {cap.labels.map((l, i) => (
          <kbd key={l} className="cap" data-codes={crossCode(cap, i)}>
            {l}
          </kbd>
        ))}
      </span>
    );
  return (
    <kbd className={`cap${cap.label.length > 1 ? ' is-word' : ''}`} {...codes}>
      {cap.label}
    </kbd>
  );
}

export function CapRow({ row }: { row: Caps }) {
  return (
    <span
      className={`caps${row.hold ? ' is-hold' : ''}${row.release ? ' is-release' : ''}`}
    >
      {row.caps.map(({ cap, join }, i) => (
        <span key={i} className="caps__one">
          {join && <i>{join}</i>}
          <One cap={cap} up={row.release} />
        </span>
      ))}
    </span>
  );
}

/** The caps of a key by its name: "Hold E", "W A S D", "Right click". */
export function Keycaps({ name }: { name: string }) {
  const row = useMemo(() => capsOf(name), [name]);
  // "Let go" alone has no key to draw.
  if (!row.caps.length) return <kbd className="cap is-word">{name}</kbd>;
  return (
    <>
      {row.hold && <em className="caps__hold">hold</em>}
      <CapRow row={row} />
    </>
  );
}
