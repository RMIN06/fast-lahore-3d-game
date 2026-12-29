import { useEffect, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent, ReactNode } from 'react';
import { useAppStore } from '../state/app-store';
import { useSceneStore } from '../state/scene-store';
import { DEFAULT_MIX, DETAIL_LEVELS, DETAILS, GRAPHICS } from '../systems/save';
import type { Detail, Settings } from '../systems/save';
import { advice, STEP_NAMES, TARGETS } from '../systems/quality';
import { stepOf } from '../systems/presets';
import { ClockChoice } from './ClockChoice';
import { MenuPage } from './menus/MenuPage';
import { ALL_KEYS, changed, fresh, GROUPS } from './menus/settings-model';
import type { GroupId } from './menus/settings-model';
import { useMenuStore } from './menus/store';
import { useFps } from './use-fps';
import './menus/settings.css';

const MIX = [
  ['ambience', 'Ambience', 'Birds, wind, traffic, people far away.'],
  ['effects', 'Effects', 'Balls, doors, cars and everything you touch.'],
  ['footsteps', 'Footsteps', 'Your own steps and those of others.'],
  ['ui', 'Interface', 'The small sounds of menus and messages.'],
] as const;

const QUALITY_LABELS: Record<Settings['graphics'], string> = {
  auto: 'Automatic',
  smooth: 'Smooth',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  ultra: 'Ultra',
};
const DETAIL_LABELS: Record<(typeof DETAILS)[number], [string, string]> = {
  sharpness: ['Sharpness', 'How fine the picture is drawn. Costs the most.'],
  shadows: ['Shadows', 'How sharp shadows are, and how often they are drawn.'],
  plants: ['Trees and grass', 'How many leaves and blades you see.'],
  people: ['People', 'How many students are about at once.'],
  distance: ['View distance', 'How far away things are still drawn.'],
  effects: ['Glow and reflections', 'Puddles, glass, lamps and soft corners.'],
};
const LEVEL_LABELS: Record<(typeof DETAIL_LEVELS)[number], string> = {
  smooth: 'Lowest',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
};

/** What the game runs at right now, so the player can judge a choice at once. */
function LiveSpeed({ graphics }: { graphics: Settings['graphics'] }) {
  useSceneStore((s) => s.step); // Automatic moves while the menu is open
  const fps = useFps();
  return (
    <p className="speed glass" data-testid="speed">
      <b>{fps ?? '–'} FPS</b> {STEP_NAMES[stepOf(graphics)]} picture.{' '}
      {fps !== undefined && advice(fps, graphics === 'auto')}
    </p>
  );
}

/** One choice of a few, all in sight: no list has to be opened. */
function Choice<T extends string>({
  title,
  name,
  say,
  of,
  value,
  pick,
}: {
  title: string;
  name: string;
  say: string;
  of: readonly (readonly [T, string])[];
  value: T;
  pick: (value: T) => void;
}) {
  return (
    <fieldset className="pills" data-say={say}>
      <legend>{title}</legend>
      {of.map(([id, label]) => (
        <label key={id}>
          <input
            type="radio"
            name={name}
            value={id}
            checked={value === id}
            onChange={() => pick(id)}
          />
          {label}
        </label>
      ))}
    </fieldset>
  );
}

function Switch({
  title,
  say,
  on,
  set,
  testId,
}: {
  title: string;
  say: string;
  on: boolean;
  set: (on: boolean) => void;
  testId?: string;
}) {
  return (
    <label className="check" data-say={say}>
      <input
        type="checkbox"
        data-testid={testId}
        checked={on}
        onChange={(e) => set(e.target.checked)}
      />
      {title}
    </label>
  );
}

function Slider({
  title,
  label = title,
  say,
  value,
  set,
  min = 0,
  max = 100,
  step = 1,
}: {
  title: string;
  label?: string;
  say: string;
  /** In percent. */
  value: number;
  set: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
}) {
  return (
    <label className="slider" data-say={say}>
      <span>{title}</span> <output>{value}%</output>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => set(Number(e.target.value))}
        aria-label={label}
      />
    </label>
  );
}

const ROWS = 'input, summary, button';
/** The things of the list one after another; a group of choices counts once. */
const rowsOf = (list: HTMLElement) =>
  [...list.querySelectorAll<HTMLElement>(ROWS)].filter(
    (el) =>
      !el.matches(':disabled') &&
      el.checkVisibility() &&
      (!(el instanceof HTMLInputElement) || el.type !== 'radio' || el.checked),
  );

/** On a slider Left and Right change it; Up and Down go on, as everywhere else. */
function pastSliders(e: KeyboardEvent<HTMLElement>) {
  const by = { ArrowDown: 1, ArrowUp: -1 }[e.code];
  if (!by || !(e.target as Element).matches('input[type="range"]')) return;
  const rows = rowsOf(e.currentTarget),
    to = rows[rows.indexOf(e.target as HTMLElement) + by];
  if (!to) return;
  e.preventDefault();
  to.focus();
  to.scrollIntoView({ block: 'nearest' });
}

/** Everything in one list by groups; the game behind shows every change at once. */
export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const settings = useAppStore((s) => s.settings);
  const setSettings = useAppStore((s) => s.setSettings);
  const playing = useAppStore((s) => s.screen === 'game');
  const [part, setPart] = useState(() => useMenuStore.getState().settings);
  const [say, setSay] = useState('');
  const [sure, setSure] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const jumped = useRef(0);
  const detail = settings.detail ?? {};
  const mix = { ...DEFAULT_MIX, ...settings.audio };
  const setDetail = (key: keyof Detail, level: string) => {
    const next = { ...detail };
    if (level) next[key] = level as NonNullable<Detail[typeof key]>;
    else delete next[key];
    setSettings({ detail: Object.keys(next).length ? next : undefined });
  };

  const keep = (id: string) => {
    setPart(id);
    useMenuStore.setState({ settings: id });
  };
  const groupAt = (id: string) =>
    list.current?.querySelector<HTMLElement>(`[data-group="${id}"]`);
  const jump = (id: string) => {
    const to = groupAt(id);
    if (!list.current || !to) return;
    jumped.current = performance.now();
    keep(id);
    list.current.scrollTop = to.offsetTop - list.current.offsetTop;
    rowsOf(to)
      .find((el) => !el.matches('.reset'))
      ?.focus({ preventScroll: true });
  };
  // Open again where it was left.
  const [begin] = useState(part);
  useEffect(() => jump(begin), [begin]); // eslint-disable-line react-hooks/exhaustive-deps

  const look = (e: { target: EventTarget }) => {
    const row = (e.target as Element).closest<HTMLElement>('[data-say]');
    if (row) setSay(row.dataset['say'] ?? '');
  };
  const focused = (e: FocusEvent<HTMLElement>) => {
    look(e);
    const id = e.target.closest<HTMLElement>('[data-group]')?.dataset['group'];
    if (id && id !== part) keep(id);
  };
  const scrolled = () => {
    const box = list.current;
    if (!box || performance.now() - jumped.current < 200) return;
    const end = box.scrollTop + box.clientHeight >= box.scrollHeight - 4;
    const at = GROUPS.filter(
      (g) =>
        (groupAt(g.id)?.offsetTop ?? Infinity) - box.offsetTop <=
        box.scrollTop + 60,
    ).at(-1);
    const id = end ? GROUPS.at(-1)!.id : at?.id;
    if (id && id !== part) keep(id);
  };

  /** A group, with a way back to the beginning once something in it was changed. */
  const group = (id: GroupId, children: ReactNode) => {
    const { title, keys } = GROUPS.find((g) => g.id === id)!;
    const mine = changed(settings, keys);
    return (
      <section data-group={id} aria-label={title}>
        <h3>
          {title}
          {mine.length > 0 && (
            <button
              className="reset"
              aria-label={`Reset ${title}`}
              data-say="Puts this part back as it was in the beginning."
              onClick={() => setSettings(fresh(keys))}
            >
              Reset
            </button>
          )}
        </h3>
        {children}
      </section>
    );
  };

  const all = changed(settings, ALL_KEYS);
  return (
    <MenuPage
      title="Settings"
      className="settings"
      back={onClose}
      parts={GROUPS}
      part={part}
      pick={jump}
      foot={
        <>
          {all.length > 0 && (
            <button
              className={sure ? 'leave' : ''}
              onBlur={() => setSure(false)}
              onClick={() => {
                if (!sure) return setSure(true);
                setSettings(fresh(ALL_KEYS));
                setSure(false);
              }}
            >
              {sure ? 'Really reset all?' : 'Reset everything'}
            </button>
          )}
          <p className="page__say">{say}</p>
        </>
      }
      aside={playing && <LiveSpeed graphics={settings.graphics} />}
    >
      <div
        className="page__list"
        ref={list}
        onFocus={focused}
        onPointerOver={look}
        onScroll={scrolled}
        onKeyDownCapture={pastSliders}
      >
        {group(
          'picture',
          <>
            <Choice
              title="Picture quality"
              name="graphics"
              say="Automatic is best for most: it keeps the finest picture that runs smoothly here. The others stay fixed."
              of={GRAPHICS.map((g) => [g, QUALITY_LABELS[g]] as const)}
              value={settings.graphics}
              pick={(graphics) => setSettings({ graphics })}
            />
            {settings.graphics === 'auto' && (
              <Choice
                title="Automatic aims for"
                name="target-fps"
                say="More pictures a second feel smoother, fewer leave room for a richer picture."
                of={TARGETS.map((f) => [String(f), `${f} FPS`] as const)}
                value={String(settings.targetFps ?? 60)}
                pick={(f) =>
                  setSettings({
                    targetFps: TARGETS.find((t) => String(t) === f)!,
                  })
                }
              />
            )}
            <details className="fine-tune" open={Boolean(settings.detail)}>
              <summary data-say="Single parts of the picture, apart from the rest.">
                Fine-tune the picture
              </summary>
              {DETAILS.map((key) => (
                <Choice
                  key={key}
                  title={DETAIL_LABELS[key][0]}
                  name={`detail-${key}`}
                  say={DETAIL_LABELS[key][1]}
                  of={[
                    ['', 'Same'],
                    ...DETAIL_LEVELS.map((l) => [l, LEVEL_LABELS[l]] as const),
                  ]}
                  value={detail[key] ?? ''}
                  pick={(level) => setDetail(key, level)}
                />
              ))}
            </details>
          </>,
        )}
        {group(
          'sound',
          <>
            <Slider
              title="Volume"
              say="Everything together."
              value={Math.round(settings.volume * 100)}
              set={(v) => setSettings({ volume: v / 100 })}
            />
            {MIX.map(([key, label, about]) => (
              <Slider
                key={key}
                title={label}
                label={`${label} volume`}
                say={about}
                value={Math.round(mix[key] * 100)}
                set={(v) => setSettings({ audio: { ...mix, [key]: v / 100 } })}
              />
            ))}
          </>,
        )}
        {group(
          'controls',
          <>
            <Slider
              title="Mouse speed"
              say="How fast the mouse turns the view and aims in the games."
              min={25}
              max={300}
              step={5}
              value={Math.round((settings.mouse ?? 1) * 100)}
              set={(v) => setSettings({ mouse: v / 100 })}
            />
            <Switch
              title="Arrow keys turn"
              say="Left and Right arrow then turn you round. A and D still step sideways."
              on={settings.arrowKeysTurn ?? false}
              set={(arrowKeysTurn) => setSettings({ arrowKeysTurn })}
            />
          </>,
        )}
        {group(
          'comfort',
          <>
            <Switch
              title="Scary scenes"
              testId="set-scary"
              say="Off: the same moments are bright and short."
              on={settings.scary ?? true}
              set={(scary) => setSettings({ scary })}
            />
            <Switch
              title="Screen shake"
              testId="set-shake"
              say="The picture trembles at a hard hit."
              on={settings.shake ?? true}
              set={(shake) => setSettings({ shake })}
            />
            <Switch
              title="Motion blur (high quality only)"
              testId="set-motion-blur"
              say="Fast things are drawn soft. Only with a high picture."
              on={settings.motionBlur ?? true}
              set={(motionBlur) => setSettings({ motionBlur })}
            />
          </>,
        )}
        {group(
          'screen',
          <>
            <Slider
              title="Size of the display"
              say="How large clock, place, task and bars are while you play."
              min={80}
              max={160}
              step={5}
              value={Math.round((settings.hudScale ?? 1) * 100)}
              set={(v) => setSettings({ hudScale: v / 100 })}
            />
            <Switch
              title="Always show the display"
              testId="set-hud-always"
              say="Clock, place, task and bars stay. Off: they come when you need them."
              on={settings.hudAlways ?? false}
              set={(hudAlways) => setSettings({ hudAlways })}
            />
            <Switch
              title="Mini-map"
              testId="set-minimap"
              say="The small map in the corner, with the way to your goal."
              on={settings.miniMap ?? true}
              set={(miniMap) => setSettings({ miniMap })}
            />
            <Switch
              title="Show FPS while playing"
              say="A small number in the corner: how smoothly it runs."
              on={settings.showFps ?? false}
              set={(showFps) => setSettings({ showFps })}
            />
          </>,
        )}
        {group(
          'time',
          <div data-say="Lahore time has the hour, the sun and the crowd of the real campus right now. A fast day lasts 24 minutes.">
            <ClockChoice name="clock-settings" />
          </div>,
        )}
      </div>
    </MenuPage>
  );
}
