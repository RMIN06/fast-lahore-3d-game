import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useAppStore } from '../state/app-store';
import { loadedCampus } from '../world/campus';
import {
  BODIES,
  DEFAULT_AVATAR,
  HAIR_STYLES,
  OUTFIT_COLORS,
  SKIN_TONES,
  rollNumberWarning,
  SAMPLE_ROLL_NUMBER,
} from '../systems/save';
import type { Avatar } from '../systems/save';
import { playerConfigFor } from '../systems/player-controller';
import { AvatarView } from './AvatarView';
import { ClockChoice } from './ClockChoice';
import { GateScene } from './title/GateScene';
import { useSheet } from './title/stage';
import { useArrival, useFarewell } from './title/travel';

const HAIR_NAME: Record<Avatar['hair'], string> = {
  short: 'Short',
  long: 'Long',
  tied: 'Tied back',
  covered: 'Covered',
};
/** Every woman has her head covered: for her the same choice is the scarf. */
const SCARF_NAME: Record<Avatar['hair'], string> = {
  short: 'Hijab',
  long: 'Wide hijab',
  tied: 'Long hijab',
  covered: 'Hijab and glasses',
};

const ARRIVAL_MS = 560;

/** Registration (GAMEPLAY_SPEC §1): the student card for the guard. Fictional, local only. */
export function RegisterScreen() {
  const startNewGame = useAppStore((s) => s.startNewGame);
  const setScreen = useAppStore((s) => s.setScreen);
  const departments = loadedCampus.campus.departments;
  const [rollNumber, setRollNumber] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [avatar, setAvatar] = useState<Avatar>(DEFAULT_AVATAR);
  const [handed, setHanded] = useState(false);
  const page = useSheet<HTMLDivElement>();
  const photo = useRef<HTMLCanvasElement>(null);
  const warning = rollNumber.trim() ? rollNumberWarning(rollNumber) : undefined;
  const ready = rollNumber.trim().length > 0 && departmentId !== '';
  const woman = avatar.body === 'female';
  const height = playerConfigFor(avatar.body).height;

  useArrival(page);
  // The 3D figure costs a moment to build: it steps in when the arch is open.
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setArrived(true), ARRIVAL_MS);
    return () => clearTimeout(timer);
  }, []);
  // The guard takes the card, the gate swings open, and one walks into the light.
  useFarewell(page, handed ? 'going--gate' : undefined, 900);

  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.code === 'Escape') setScreen('title');
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [setScreen]);
  // One picture later: the page has to know first that the card was handed over.
  useEffect(() => {
    if (!handed) return;
    startNewGame({
      rollNumber: rollNumber.trim(),
      ...(displayName.trim() ? { displayName: displayName.trim() } : {}),
      departmentId,
      avatar,
    });
  }, [handed, startNewGame, rollNumber, displayName, departmentId, avatar]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready) setHanded(true);
  };
  const pick = <K extends keyof Avatar>(key: K, value: Avatar[K]) =>
    setAvatar((a) => ({ ...a, [key]: value }));

  return (
    <div className="screen start register-screen" ref={page}>
      <GateScene ready={ready} />
      <div className="start__shade gate__shade" />
      <form className="words register" onSubmit={submit}>
        <h1>
          <small>Guard, Gate 3</small>
          Card, please.
        </h1>
        <svg className="card__ribbon" viewBox="0 0 760 640" aria-hidden>
          <path d="M392 96C392 -40 190 40 118 262S-10 560 -60 660" />
          <path d="M392 96C392 -40 190 40 118 262S-10 560 -60 660" />
        </svg>
        <div className={`card ${ready ? 'card--ready' : ''}`}>
          <i className="card__slot" />
          <header aria-hidden>
            <b>Student card</b>
            <span>Lahore campus</span>
          </header>
          <canvas
            className="card__photo"
            ref={photo}
            width={172}
            height={214}
            aria-hidden
          />
          <div className="card__lines">
            <label className="card__name" data-arrows="start">
              Name
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={40}
                aria-label="Display name (optional)"
                placeholder="Your name"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <label>
              Roll number *
              <input
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value)}
                placeholder={SAMPLE_ROLL_NUMBER}
                required
                aria-describedby="roll-warning"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <label>
              Department *
              <select
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                required
              >
                <option value="">Choose…</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <p id="roll-warning" role="status" className="card__warning">
            {warning ?? ''}
          </p>
        </div>
        <div className="card__go">
          <button type="submit" className="go" disabled={!ready}>
            Start <kbd aria-hidden>Enter</kbd>
          </button>
          <button
            type="button"
            className="go go--quiet"
            onClick={() => setScreen('title')}
          >
            Back <kbd aria-hidden>Esc</kbd>
          </button>
        </div>
        <p className="card__note">
          These are the departments on the campus map. Everything stays in this
          browser.
        </p>
        <div className="register__figure">
          {arrived && (
            <AvatarView avatar={avatar} height={height} photo={photo} />
          )}
        </div>
        <div className="look">
          <h2>Your look</h2>
          <div className="pills" role="radiogroup" aria-label="Body">
            {BODIES.map((b) => (
              <label key={b}>
                <input
                  type="radio"
                  name="body"
                  checked={avatar.body === b}
                  onChange={() => pick('body', b)}
                />
                {b === 'male' ? 'Male' : 'Female'}
              </label>
            ))}
          </div>
          <label className="look__hair">
            {woman ? 'Scarf' : 'Hair'}
            <select
              value={avatar.hair}
              onChange={(e) => pick('hair', e.target.value as Avatar['hair'])}
            >
              {HAIR_STYLES.map((h) => (
                <option key={h} value={h}>
                  {(woman ? SCARF_NAME : HAIR_NAME)[h]}
                </option>
              ))}
            </select>
          </label>
          <Swatches
            label="Outfit colour"
            colours={OUTFIT_COLORS}
            value={avatar.outfitColor}
            onPick={(c) => pick('outfitColor', c)}
          />
          <Swatches
            label="Skin tone"
            colours={SKIN_TONES}
            value={avatar.skinTone}
            onPick={(c) => pick('skinTone', c)}
          />
          <ClockChoice name="clock-register" />
        </div>
      </form>
    </div>
  );
}

function Swatches<C extends string>({
  label,
  colours,
  value,
  onPick,
}: {
  label: string;
  colours: readonly C[];
  value: string;
  onPick: (colour: C) => void;
}) {
  return (
    <div className="look__row">
      <p>{label}</p>
      <div className="look__colours" role="radiogroup" aria-label={label}>
        {colours.map((c, i) => (
          <button
            type="button"
            key={c}
            role="radio"
            aria-checked={value === c}
            aria-label={`${label} ${i + 1}`}
            style={{ backgroundColor: c }}
            onClick={() => onPick(c)}
          />
        ))}
      </div>
    </div>
  );
}
