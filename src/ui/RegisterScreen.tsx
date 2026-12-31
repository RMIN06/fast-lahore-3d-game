import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useAppStore } from '../state/app-store';
import { loadedCampus } from '../world/campus';
import {
  DEFAULT_AVATAR,
  rollNumberWarning,
  SAMPLE_ROLL_NUMBER,
} from '../systems/save';
import type { Avatar } from '../systems/save';
import { playerConfigFor } from '../systems/player-controller';
import { AvatarView } from './AvatarView';
import { LookPanel } from './LookPanel';
import { usePictureStore } from '../state/picture-store';
import { PICTURE_TYPES } from '../systems/own-picture';
import { ovalOf } from '../systems/own-face';
import { faceIn, openPicture } from '../world/own-figure';
import { readLook, takeAfter } from '../systems/look-from-picture';
import type { Reading } from '../systems/look-from-picture';
import { GateScene } from './title/GateScene';
import { useSheet } from './title/stage';
import { guestOf, useAccountStore } from '../account/store';
import { useArrival, useFarewell } from './title/travel';
import './title/register.css';

const ARRIVAL_MS = 560;

/** A new face is shown from close by so long (ms). */
const SHOWN = 6000;

/** Registration (GAMEPLAY_SPEC §1): the student card for the guard. */
export function RegisterScreen() {
  const startNewGame = useAppStore((s) => s.startNewGame);
  const setScreen = useAppStore((s) => s.setScreen);
  const departments = loadedCampus.campus.departments;
  // Who has signed in has the number of the account.
  const signedIn = useAccountStore((s) => s.roll);
  const guest = guestOf(signedIn);
  const [rollNumber, setRollNumber] = useState(signedIn ?? '');
  const [displayName, setDisplayName] = useState(guest ?? '');
  const [departmentId, setDepartmentId] = useState('');
  const [avatar, setAvatar] = useState<Avatar>(DEFAULT_AVATAR);
  const [handed, setHanded] = useState(false);
  // The figure takes after the picture, also after one that was kept from another day.
  const picture = usePictureStore((s) => s.picture);
  const taken = useRef<Reading>(undefined);
  const { faceOn, found } = usePictureStore();
  const faced = !!picture && faceOn && !!found;
  const [faceTab, setFaceTab] = useState(false);
  // The new face is shown from close by for a moment, then the whole figure again.
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    if (!fresh) return;
    const wait = setTimeout(() => setFresh(false), SHOWN);
    return () => clearTimeout(wait);
  }, [fresh]);
  useEffect(() => {
    if (!picture) return;
    let live = true;
    void (async () => {
      usePictureStore.setState({ looking: true });
      const pixels = await openPicture(picture);
      // Without the finder (no internet) the colours are read as well as they can be.
      const face = await faceIn(picture).catch(() => null);
      const seen = readLook(
        pixels,
        face ? ovalOf(face.points, pixels) : undefined,
      );
      if (!live) return;
      usePictureStore.setState({
        looking: false,
        faceless: face === undefined || (!face && !seen),
      });
      if (!seen || face === undefined) return;
      const before = taken.current;
      taken.current = seen;
      if (face && usePictureStore.getState().faceOn) setFresh(true);
      setAvatar((now) =>
        takeAfter(
          now,
          seen,
          before,
          !!face && usePictureStore.getState().faceOn,
        ),
      );
    })().catch(() => {
      if (live) usePictureStore.setState({ looking: false, faceless: true });
    });
    return () => {
      live = false;
    };
  }, [picture]);
  const page = useSheet<HTMLDivElement>();
  const photo = useRef<HTMLCanvasElement>(null);
  const warning =
    rollNumber.trim() && !guest ? rollNumberWarning(rollNumber) : undefined;
  const ready = rollNumber.trim().length > 0 && departmentId !== '';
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
      // In the open list the same key only closes the list.
      if (event.target instanceof HTMLOptionElement) return;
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
            <b>{guest ? 'Visitor card' : 'Student card'}</b>
            <span>Lahore campus</span>
          </header>
          <canvas
            className="card__photo"
            ref={photo}
            width={172}
            height={214}
            aria-hidden
          />
          <OwnPicture />
          <div className="card__lines">
            <label className="card__name" data-arrows="start">
              Name
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={40}
                // A guest is called by his ID.
                readOnly={guest !== undefined}
                aria-label="Display name (optional)"
                placeholder="Your name"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <label>
              {guest ? 'ID' : 'Roll number *'}
              <input
                value={rollNumber}
                onChange={(e) => setRollNumber(e.target.value)}
                placeholder={SAMPLE_ROLL_NUMBER}
                required
                readOnly={signedIn !== undefined}
                aria-describedby="roll-warning"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            <label>
              Department *
              <select
                className="card__list"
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
          These are the departments on the campus map.{' '}
          {signedIn
            ? `Your progress is saved under your ${guest ? 'ID' : 'roll number'}.`
            : 'Everything stays in this browser.'}{' '}
          Your own picture is never sent anywhere, not even to friends.
        </p>
        <div className="register__figure">
          {arrived && (
            <AvatarView
              avatar={avatar}
              height={height}
              photo={photo}
              atYou={faced}
              close={faceTab || (faced && fresh)}
            />
          )}
        </div>
        <LookPanel avatar={avatar} onChange={setAvatar} onPart={setFaceTab} />
      </form>
    </div>
  );
}

/** A picture of one's own in place of the drawn face; it stays in this browser. */
function OwnPicture() {
  const {
    picture,
    problem,
    faceless,
    looking,
    faceOn,
    showFace,
    choose,
    remove,
  } = usePictureStore();
  const file = useRef<HTMLInputElement>(null);
  return (
    <>
      {picture && (
        <img className="card__photo" src={picture} alt="Your own picture" />
      )}
      <div className="card__picture">
        <button type="button" onClick={() => file.current?.click()}>
          {picture ? 'Change' : 'Use my picture'}
        </button>
        {picture && (
          <button type="button" onClick={remove}>
            Remove
          </button>
        )}
        <input
          ref={file}
          type="file"
          accept={PICTURE_TYPES.join()}
          hidden
          aria-label="Your own picture"
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            // The same file again counts as a new choice.
            e.target.value = '';
            if (chosen) void choose(chosen);
          }}
        />
      </div>
      {picture && !problem && (
        <p className="card__took" role="status">
          {looking ? (
            'Looking for your face …'
          ) : faceless ? (
            'No face found. Take one from the front, in good light.'
          ) : (
            <label>
              <input
                type="checkbox"
                checked={faceOn}
                onChange={(e) => showFace(e.target.checked)}
              />
              My face on my figure
            </label>
          )}
        </p>
      )}
      {problem && (
        <p className="card__problem" role="alert">
          {problem}
        </p>
      )}
    </>
  );
}
