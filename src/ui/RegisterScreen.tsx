import { useState } from 'react';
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
import { useTilt } from './motion';
import { Backdrop } from './title/Backdrop';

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

/** Registration (GAMEPLAY_SPEC §1): fictional, local only. */
export function RegisterScreen() {
  const startNewGame = useAppStore((s) => s.startNewGame);
  const setScreen = useAppStore((s) => s.setScreen);
  const departments = loadedCampus.campus.departments;
  const [rollNumber, setRollNumber] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [avatar, setAvatar] = useState<Avatar>(DEFAULT_AVATAR);
  const tilt = useTilt<HTMLDivElement>();
  const warning = rollNumber.trim() ? rollNumberWarning(rollNumber) : undefined;
  const ready = rollNumber.trim().length > 0 && departmentId !== '';
  const woman = avatar.body === 'female';
  const height = playerConfigFor(avatar.body).height;
  const department = departments.find((d) => d.id === departmentId)?.name;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    startNewGame({
      rollNumber: rollNumber.trim(),
      ...(displayName.trim() ? { displayName: displayName.trim() } : {}),
      departmentId,
      avatar,
    });
  };
  const pick = <K extends keyof Avatar>(key: K, value: Avatar[K]) =>
    setAvatar((a) => ({ ...a, [key]: value }));

  return (
    <div className="screen register-screen" ref={tilt}>
      <Backdrop zoom={1.5} />
      <form className="register" onSubmit={submit}>
        <div className="title-card register__desk">
          <h1>Register</h1>
          <div className="register__who">
            <label>
              Roll number *
              <input
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value)}
                placeholder={SAMPLE_ROLL_NUMBER}
                required
                aria-describedby="roll-warning"
              />
            </label>
            <label>
              Display name (optional)
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={40}
              />
            </label>
          </div>
          <p id="roll-warning" role="status" className="warning">
            {warning ?? ''}
          </p>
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
          <fieldset className="avatar">
            <legend>Avatar</legend>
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
            <label className="avatar__hair">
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
            <div>
              <p className="swatch-label">Skin tone</p>
              <div
                className="swatches"
                role="radiogroup"
                aria-label="Skin tone"
              >
                {SKIN_TONES.map((c, i) => (
                  <button
                    type="button"
                    key={c}
                    role="radio"
                    aria-checked={avatar.skinTone === c}
                    aria-label={`Skin tone ${i + 1}`}
                    style={{ backgroundColor: c }}
                    onClick={() => pick('skinTone', c)}
                  />
                ))}
              </div>
            </div>
            <div>
              <p className="swatch-label">Outfit colour</p>
              <div
                className="swatches"
                role="radiogroup"
                aria-label="Outfit colour"
              >
                {OUTFIT_COLORS.map((c, i) => (
                  <button
                    type="button"
                    key={c}
                    role="radio"
                    aria-checked={avatar.outfitColor === c}
                    aria-label={`Outfit colour ${i + 1}`}
                    style={{ backgroundColor: c }}
                    onClick={() => pick('outfitColor', c)}
                  />
                ))}
              </div>
            </div>
          </fieldset>
          <ClockChoice name="clock-register" />
          <div className="menu menu--row">
            <button type="button" onClick={() => setScreen('title')}>
              Back
            </button>
            <button type="submit" className="primary" disabled={!ready}>
              Start
            </button>
          </div>
          <p className="panel__hint">
            These are the departments on the campus map. Everything stays in
            this browser.
          </p>
        </div>
        <div className="register__stage">
          <AvatarView avatar={avatar} height={height} />
          {/* What the form already says, drawn as a student card. */}
          <div className="student-card" aria-hidden>
            <b>{displayName.trim() || 'Your name'}</b>
            <span className="student-card__roll">
              {rollNumber.trim() || SAMPLE_ROLL_NUMBER}
            </span>
            <span>{department ?? 'Your department'}</span>
          </div>
        </div>
      </form>
    </div>
  );
}
