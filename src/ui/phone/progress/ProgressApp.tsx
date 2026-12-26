import { useConductStore, MOST_NOTICES } from '../../../state/conduct-store';
import { Bomb, Tiles } from '../../conduct-parts';
import { BOMBS_NEEDED, many, missionTitle } from '../../conduct-words';
import './progress.css';

/** Missions done, points, bombs and confidence. Nothing about faith is here. */
export default function ProgressApp() {
  const { progress, confidence, notices } = useConductStore();
  const { missions, points, bombs } = progress;
  const left = MOST_NOTICES - notices;
  return (
    <div className="progress-app" data-testid="progress-app">
      <section aria-label="Confidence">
        <Tiles gone={notices} big />
        <p>
          <strong>{confidence} %</strong>
          confidence
        </p>
        <p className="progress-app__note">
          {notices === 0
            ? 'No DC notice in this visit. Keep it that way.'
            : left === 1
              ? 'One more DC notice and everything here is gone.'
              : `${many(left, 'more DC notice')} and everything here is gone.`}
        </p>
      </section>
      <section aria-label="Bombs" data-testid="progress-bombs">
        <div className="progress-app__bombs">
          {Array.from({ length: BOMBS_NEEDED }, (_, i) => (
            <Bomb key={i} empty={i >= bombs} />
          ))}
          <strong>
            {bombs}/{BOMBS_NEEDED}
          </strong>
        </div>
        <p className="progress-app__note">
          {bombs >= BOMBS_NEEDED
            ? 'Enough for F Block.'
            : 'F Block needs four. Missions give them, and some lie hidden on the campus.'}
        </p>
      </section>
      <section aria-label="Missions">
        <h3>
          <span>{many(missions.length, 'mission')} done</span>
          <span className="progress-app__points">
            <b className="point" aria-hidden />
            {many(points, 'point')}
          </span>
        </h3>
        {missions.length ? (
          <ul>
            {missions.map((m) => (
              <li key={m}>{missionTitle(m)}</li>
            ))}
          </ul>
        ) : (
          <p className="progress-app__note">
            Nothing yet. Open Games and play one to its end.
          </p>
        )}
      </section>
    </div>
  );
}
