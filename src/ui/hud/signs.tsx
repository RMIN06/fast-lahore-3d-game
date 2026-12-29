import type { FeedSign } from './feed';
import type { ReasonSign } from './reason-sign';

// The signs of the HUD: drawn here, with plain shapes of our own. Every value has
// one sign, so nothing is told by colour alone.

export type MeterSign = 'health' | 'stamina' | 'confidence';

const METER: Record<MeterSign, JSX.Element> = {
  health: (
    <path d="M12 20.500c-5.200-4.100-8.500-6.900-8.500-10.600a4.600 4.600 0 0 1 8.500-2.500 4.600 4.600 0 0 1 8.500 2.500c0 3.700-3.300 6.500-8.500 10.600Z" />
  ),
  stamina: <path d="M13.500 2 5 13.500h5.500L9.500 22 19 10h-5.500Z" />,
  // A marigold: the flower of every stall at the gate.
  confidence: (
    <>
      {Array.from({ length: 8 }, (_, i) => (
        <circle
          key={i}
          cx={12 + Math.cos((i * Math.PI) / 4) * 6.4}
          cy={12 + Math.sin((i * Math.PI) / 4) * 6.4}
          r="3.100"
        />
      ))}
      <circle cx="12" cy="12" r="3.600" />
    </>
  ),
};

export function MeterMark({ sign }: { sign: MeterSign }) {
  return (
    <svg className="hud-sign" viewBox="0 0 24 24" aria-hidden>
      {METER[sign]}
    </svg>
  );
}

/** A letter of the committee: an outline while somebody only looks, filled once it is written. */
export function NoticeMark({ state }: { state: 'none' | 'seen' | 'given' }) {
  return (
    <svg className={`notice-mark is-${state}`} viewBox="0 0 24 24" aria-hidden>
      <path
        className="notice-mark__sheet"
        d="M5.500 2.500H15l4.500 4.500v14.500h-14Z"
      />
      <path className="notice-mark__fold" d="M15 2.500V7h4.500" />
      <path className="notice-mark__lines" d="M8.500 10.500h7M8.500 13.500h4" />
      <circle className="notice-mark__seal" cx="14.500" cy="17" r="2.400" />
    </svg>
  );
}

const REASON: Record<ReasonSign, JSX.Element> = {
  paper: <path d="M3 11.500 21 4l-5 16-4-6.500ZM12 13.500 21 4" />,
  phone: (
    <path d="M8.500 2.500h7A1.500 1.500 0 0 1 17 4v16a1.500 1.500 0 0 1-1.500 1.500h-7A1.500 1.500 0 0 1 7 20V4a1.500 1.500 0 0 1 1.500-1.500ZM11 18.500h2" />
  ),
  noise: (
    <path d="M4 9.500h3.500L12 6v12l-4.500-3.500H4ZM15 9.500a3.500 3.500 0 0 1 0 5M17.500 7a7 7 0 0 1 0 10" />
  ),
  whisper: (
    <path d="M4 5h16v10h-8.500l-4 4v-4H4ZM8.500 10h.5M12 10h.5M15.500 10h.5" />
  ),
  car: (
    <path d="M3.500 16.500v-3.500l2-5h13l2 5v3.500ZM5 13h14M7.500 16.500v2M16.500 16.500v2" />
  ),
  fight: (
    <path d="m12 2.500 2 6 6-2.200-3.200 5.500 4.700 3.700-6.200.4L14 22l-2.800-5.300-5.800 2 2.200-5.600L2.500 9.500l6-.4Z" />
  ),
  button: (
    <path d="M12 3.500a8.500 8.500 0 1 1 0 17 8.500 8.500 0 0 1 0-17ZM12 8.500a3.500 3.500 0 1 1 0 7 3.500 3.500 0 0 1 0-7Z" />
  ),
  plain: <path d="M12 4.500v9.500M12 18v.5" />,
};

export function ReasonMark({ sign }: { sign: ReasonSign }) {
  return (
    <svg className="reason-mark" viewBox="0 0 24 24" aria-hidden>
      {REASON[sign]}
    </svg>
  );
}

const FEED: Record<FeedSign, JSX.Element> = {
  note: <path d="M12 7.500a4.500 4.500 0 1 1 0 9 4.500 4.500 0 0 1 0-9Z" />,
  good: <path d="m5 12.500 4.500 4.500L19 7.500" />,
  bad: <path d="M12 4.500v9.500M12 18v.5" />,
  friend: (
    <path d="M12 4.500a3.500 3.500 0 1 1 0 7 3.500 3.500 0 0 1 0-7ZM5 20c.6-4 3.200-6 7-6s6.400 2 7 6" />
  ),
  place: (
    <path d="M12 21.500c-4-4.800-6-8-6-11a6 6 0 0 1 12 0c0 3-2 6.200-6 11ZM12 8.500a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z" />
  ),
};

export function FeedMark({ sign }: { sign: FeedSign }) {
  return (
    <svg className={`feed-mark is-${sign}`} viewBox="0 0 24 24" aria-hidden>
      {FEED[sign]}
    </svg>
  );
}
