import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useAppStore } from '../state/app-store';
import {
  choicesOf,
  cleanLine,
  FRAMES,
  LINE_LENGTH,
  LOOKS,
  OWN_POSES,
  POSE_CHOICES,
  SPOTS,
} from '../systems/photo-choices';
import type {
  Frame,
  Look,
  OwnPose,
  PhotoChoices,
  Spot,
} from '../systems/photo-choices';
import { DEFAULT_AVATAR } from '../systems/save';
import { canPose, OWN_LABEL, POSE_LABEL, surprise } from './formation';
import { deeds, useGroupPhotoStore } from './store';

const TABS = ['Poses', 'People', 'Print'] as const;
type Tab = (typeof TABS)[number];
const POSE_NAMES: Record<PhotoChoices['pose'], string> = {
  turn: 'One after the other',
  ...POSE_LABEL,
  own: 'Everybody their own',
};
const SPOT_NAMES: Record<Spot, string> = {
  left: 'On the left',
  middle: 'In the middle',
  right: 'On the right',
};
const LOOK_NAMES: Record<Look, string> = {
  natural: 'Natural',
  warm: 'Warm',
  mono: 'Black and white',
  old: 'Old print',
};
const FRAME_NAMES: Record<Frame, string> = {
  plain: 'White card',
  blue: 'Campus blue',
  none: 'No frame',
};

const change = (part: Partial<PhotoChoices>) => {
  const { settings, setSettings } = useAppStore.getState();
  setSettings({ groupPhoto: { ...choicesOf(settings.groupPhoto), ...part } });
};

/**
 * Poses, people and the look of the print. Everything is kept in the settings
 * the moment it is chosen. Keys: 1 to 3 for the parts, arrows and Enter, R for
 * a surprise, C or Esc to go on.
 */
export function Choices() {
  const stored = useAppStore((s) => s.settings.groupPhoto);
  const choices = useMemo(() => choicesOf(stored), [stored]);
  const [tab, setTab] = useState<Tab>('Poses');
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('[role=tab]')?.focus();
    const keys = (e: KeyboardEvent) => {
      // The game does not hear what is meant for the panel.
      e.stopPropagation();
      const writing = e.target instanceof HTMLInputElement;
      if (e.code === 'Escape' || (writing && e.code === 'Enter')) {
        e.preventDefault();
        if (writing) (e.target as HTMLElement).blur();
        else deeds.plan?.(false);
        return;
      }
      if (writing || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      const digit = /^(?:Digit|Numpad)([1-3])$/.exec(e.code)?.[1];
      const way = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
        e.code
      ];
      if (digit) setTab(TABS[Number(digit) - 1]!);
      else if (e.code === 'KeyC') deeds.plan?.(false);
      else if (e.code === 'KeyR') mix();
      else if (way) step(panel.current, way);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', keys, true);
    return () => window.removeEventListener('keydown', keys, true);
  }, []);

  return (
    <section
      ref={panel}
      className="photo-choices"
      data-testid="photo-choices"
      aria-label="Choices for the group photo"
    >
      <div className="photo-choices__tabs" role="tablist">
        {TABS.map((t, i) => (
          <button
            key={t}
            role="tab"
            aria-selected={t === tab}
            onClick={() => setTab(t)}
          >
            <kbd>{i + 1}</kbd> {t}
          </button>
        ))}
      </div>
      <div className="photo-choices__part" role="tabpanel" aria-label={tab}>
        {tab === 'Poses' && <Poses choices={choices} />}
        {tab === 'People' && <People choices={choices} />}
        {tab === 'Print' && <Look choices={choices} />}
      </div>
      <button
        className="photo-choices__done"
        onClick={() => deeds.plan?.(false)}
      >
        <kbd>C</kbd> Done
      </button>
    </section>
  );
}

/** The arrows go from button to button. */
function step(panel: HTMLElement | null, by: number) {
  const all = [
    ...(panel?.querySelectorAll<HTMLElement>('button:enabled, input') ?? []),
  ];
  const now = all.indexOf(document.activeElement as HTMLElement);
  all[(now + by + all.length) % all.length]?.focus();
}

const me = () => ({
  id: 'player',
  name: 'You',
  body: (useAppStore.getState().profile?.avatar ?? DEFAULT_AVATAR).body,
});
const everybody = () => [...useGroupPhotoStore.getState().friends, me()];
const mix = () =>
  change({ pose: 'own', poses: surprise(everybody(), Math.random) });

function Pick<T extends string>(p: {
  title: string;
  all: readonly T[];
  now: T | undefined;
  names: Record<T, string>;
  set: (v: T) => void;
  children?: ReactNode;
}) {
  return (
    <fieldset>
      <legend>{p.title}</legend>
      <div className="photo-choices__row">
        {p.all.map((v) => (
          <button key={v} aria-pressed={v === p.now} onClick={() => p.set(v)}>
            {p.names[v]}
          </button>
        ))}
        {p.children}
      </div>
    </fieldset>
  );
}

function Poses({ choices }: { choices: PhotoChoices }) {
  const friends = useGroupPhotoStore((s) => s.friends);
  const people = [...friends, me()];
  const [picked, pick] = useState(people[0]!.id);
  const who = people.find((p) => p.id === picked) ?? people[0]!;
  const own = choices.pose === 'own';
  const poseOf = (id: string): OwnPose => choices.poses[id] ?? 'smile';
  return (
    <>
      <Pick
        title="Everybody"
        all={POSE_CHOICES}
        now={choices.pose}
        names={POSE_NAMES}
        set={(pose) => change({ pose })}
      >
        <button className="is-mix" onClick={mix}>
          <kbd>R</kbd> Surprise me
        </button>
      </Pick>
      <fieldset>
        <legend>Or one by one: who</legend>
        <div className="photo-choices__row">
          {people.map((p) => (
            <button
              key={p.id}
              aria-pressed={p === who || p.id === who.id}
              onClick={() => pick(p.id)}
            >
              {p.name}
              {own && <small>{OWN_LABEL[poseOf(p.id)]}</small>}
            </button>
          ))}
        </div>
      </fieldset>
      <Pick
        title={who.id === 'player' ? 'Your pose' : `Pose of ${who.name}`}
        all={OWN_POSES.filter((p) => canPose(who.body, p))}
        now={own ? poseOf(who.id) : undefined}
        names={OWN_LABEL}
        set={(pose) =>
          change({ pose: 'own', poses: { ...choices.poses, [who.id]: pose } })
        }
      />
      <p>Your own pose is for the picture that a friend takes.</p>
    </>
  );
}

function People({ choices }: { choices: PhotoChoices }) {
  const friends = useGroupPhotoStore((s) => s.friends);
  const inside = friends.filter((f) => !choices.away.includes(f.id));
  return (
    <>
      <fieldset>
        <legend>In the picture</legend>
        <div className="photo-choices__row">
          {friends.map((f) => {
            const on = inside.includes(f);
            return (
              <button
                key={f.id}
                aria-pressed={on}
                // Somebody has to be in it.
                disabled={on && inside.length === 1}
                onClick={() =>
                  change({
                    away: on
                      ? [...choices.away, f.id]
                      : choices.away.filter((id) => id !== f.id),
                  })
                }
              >
                {f.name}
                <small>{on ? 'in' : 'watches'}</small>
              </button>
            );
          })}
        </div>
      </fieldset>
      <Pick
        title="You, when a friend takes it"
        all={SPOTS}
        now={choices.spot}
        names={SPOT_NAMES}
        set={(spot) => change({ spot })}
      />
      <p>
        Women stand together and men stand together, with room between them.
        Whoever watches takes the picture when you are in it.
      </p>
    </>
  );
}

function Look({ choices }: { choices: PhotoChoices }) {
  // What is typed stays as it is until it is cleaned, so that the cursor stays too.
  const [text, setText] = useState(choices.line);
  return (
    <>
      <Pick
        title="Colours"
        all={LOOKS}
        now={choices.look}
        names={LOOK_NAMES}
        set={(look) => change({ look })}
      />
      <Pick
        title="Frame"
        all={FRAMES}
        now={choices.frame}
        names={FRAME_NAMES}
        set={(frame) => change({ frame })}
      />
      <label className="photo-choices__line">
        <span>
          Your own line{' '}
          <small>
            {[...text].length}/{LINE_LENGTH}
          </small>
        </span>
        <input
          type="text"
          value={text}
          maxLength={LINE_LENGTH}
          placeholder="For example: Batch 23, last week"
          autoComplete="off"
          onChange={(e) => {
            const line = cleanLine(e.target.value);
            setText(line);
            change({ line });
          }}
        />
      </label>
      <fieldset>
        <legend>Date</legend>
        <div className="photo-choices__row">
          <button
            aria-pressed={choices.date}
            onClick={() => change({ date: !choices.date })}
          >
            {choices.date ? 'Printed under it' : 'Left out'}
          </button>
        </div>
      </fieldset>
      <p>The line stays on this device. The album keeps the plain picture.</p>
    </>
  );
}
