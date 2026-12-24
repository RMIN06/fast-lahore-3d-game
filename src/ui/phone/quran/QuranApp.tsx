import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useClockStore } from '../../../state/clock-store';
import { useFaithStore } from '../../../state/faith-store';
import {
  askAyah,
  askSurahs,
  ayahOfDay,
  findSurahs,
  lahoreDate,
  partsOf,
} from '../../../systems/quran';
import type { Surah } from '../../../systems/quran';
import { RECITATION_ON } from '../../../systems/recitation';
import { MiniPlayer } from './Listen';
import {
  Calm,
  Choice,
  LargeButton,
  QuranCredit,
  Shown,
  Translation,
} from './parts';
import { Reader } from './Reader';
import { arabicFont, useAnswer } from './use-answer';

const AL_KAHF = 18;
const JUZ = Array.from({ length: 30 }, (_, i) => i + 1);

/** The Quran: lists, the ayah of the day and the page that is open. */
export default function QuranApp() {
  const place = useFaithStore((s) => s.place);
  const large = useFaithStore((s) => s.large);
  const { answer, again } = useAnswer('surahs', async () => {
    const [surahs] = await Promise.all([askSurahs(), arabicFont()]);
    return surahs;
  });
  const page = (
    <Calm testId="quran-app">
      <Shown answer={answer} again={again} what="The Quran">
        {(surahs) =>
          place ? (
            <Reader
              key={'juz' in place ? `juz ${place.juz}` : place.surah}
              surahs={surahs}
              place={place}
            />
          ) : (
            <Home surahs={surahs} />
          )
        }
      </Shown>
    </Calm>
  );
  if (!large) return page;
  // The large page lies over the game, not inside the tilted phone.
  return (
    <>
      <p className="faith__wait">The Quran is open on the large page.</p>
      {createPortal(
        <section className="quran-large" role="dialog" aria-label="Quran">
          {page}
        </section>,
        document.body,
      )}
    </>
  );
}

function Home({ surahs }: { surahs: Surah[] }) {
  const [list, setList] = useState<'Surahs' | 'Juz' | 'Bookmarks'>('Surahs');
  const [query, setQuery] = useState('');
  const { last, marks, friday, open, keep } = useFaithStore();
  // The weekday on the game's clock.
  const isFriday = useClockStore((s) => s.label.startsWith('Fri'));
  const kahf = surahs[AL_KAHF - 1]!;
  const found = findSurahs(surahs, query);
  return (
    <>
      <LargeButton />
      {last && (
        <button
          className="quran-card quran-card--go"
          data-testid="quran-continue"
          onClick={() => open(placeOf(last))}
        >
          <small>Continue where you were</small>
          <strong>{nameOf(surahs, last)}</strong>
        </button>
      )}
      {RECITATION_ON && <MiniPlayer surahs={surahs} />}
      {isFriday && friday && (
        <div className="quran-card" data-testid="quran-friday">
          <small>It is Friday</small>
          <p>Many Muslims read Surah {kahf.name_english} on Fridays.</p>
          <div className="faith__row">
            <button onClick={() => open({ surah: AL_KAHF })}>Open it</button>
            <button onClick={() => keep({ friday: false })}>
              Do not mention this
            </button>
          </div>
        </div>
      )}
      <AyahOfDay surahs={surahs} />
      <div className="faith__tabs" role="tablist" aria-label="Quran lists">
        {(['Surahs', 'Juz', 'Bookmarks'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            aria-selected={list === t}
            onClick={() => setList(t)}
          >
            {t}
          </button>
        ))}
      </div>
      {list === 'Surahs' && (
        <>
          <input
            type="search"
            className="faith__search"
            placeholder="Name or number"
            aria-label="Find a surah"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <ul className="surahs" data-testid="surah-list">
            {found.map((s) => (
              <li key={s.number}>
                <button onClick={() => open({ surah: s.number })}>
                  <i>{s.number}</i>
                  <span>
                    <strong>{s.name_english}</strong>
                    <small>
                      {s.name_translation} · {s.verses_count} ayahs
                    </small>
                  </span>
                  <b lang="ar" dir="rtl">
                    {s.name_arabic}
                  </b>
                </button>
              </li>
            ))}
          </ul>
          {!found.length && <p>No surah by that name.</p>}
        </>
      )}
      {list === 'Juz' && (
        <ul className="juz-list" data-testid="juz-list">
          {JUZ.map((n) => (
            <li key={n}>
              <button aria-label={`Juz ${n}`} onClick={() => open({ juz: n })}>
                {n}
              </button>
            </li>
          ))}
        </ul>
      )}
      {list === 'Bookmarks' &&
        (marks.length ? (
          <ul className="surahs" data-testid="bookmarks">
            {[...marks].sort(inOrder).map((m) => (
              <li key={m}>
                <button onClick={() => open(placeOf(m))}>
                  <span>
                    <strong>{nameOf(surahs, m)}</strong>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p>
            No bookmarks yet. Press the number at the end of an ayah to keep its
            place.
          </p>
        ))}
      <Choice
        label="Mention Surah Al-Kahf on Fridays"
        checked={friday}
        onChange={(on) => keep({ friday: on })}
      />
      <QuranCredit />
    </>
  );
}

const placeOf = (at: string) => ({ surah: partsOf(at)[0], at });
const nameOf = (surahs: readonly Surah[], key: string) => {
  const [surah, ayah] = partsOf(key);
  return `${surahs[surah - 1]?.name_english ?? `Surah ${surah}`}, ayah ${ayah}`;
};
const inOrder = (a: string, b: string) => {
  const [s, m] = partsOf(a),
    [t, n] = partsOf(b);
  return s - t || m - n;
};

function AyahOfDay({ surahs }: { surahs: Surah[] }) {
  const translation = useFaithStore((s) => s.translation);
  const open = useFaithStore((s) => s.open);
  const key = ayahOfDay(surahs, lahoreDate(Date.now()).day);
  const { answer } = useAnswer(`${key} ${translation}`, () =>
    askAyah(key, translation),
  );
  // The lists work without it, so a missing answer needs no message here.
  if (answer.state !== 'here') return null;
  return (
    <div className="quran-card" data-testid="ayah-of-day">
      <small>Ayah of the day</small>
      <p className="arabic" lang="ar" dir="rtl">
        {answer.value.arabic}
      </p>
      <Translation id={translation}>{answer.value.translation}</Translation>
      <button onClick={() => open(placeOf(key))}>
        Read it in its place: {nameOf(surahs, key)}
      </button>
    </div>
  );
}
