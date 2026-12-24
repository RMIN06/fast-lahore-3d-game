import { Fragment, memo, useEffect, useRef } from 'react';
import { useFaithStore } from '../../../state/faith-store';
import type { QuranPlace } from '../../../state/faith-store';
import {
  askBasmalah,
  askJuz,
  askSurah,
  partsOf,
  TRANSLATIONS,
} from '../../../systems/quran';
import type { Ayah, Surah, TranslationId } from '../../../systems/quran';
import { RECITATION_ON } from '../../../systems/recitation';
import { SurahPlayer } from './Listen';
import { LargeButton, QuranCredit, Shown, Translation } from './parts';
import { useAnswer } from './use-answer';

const SIZES = 5;

/** A surah or a juz to read. The words are the source's own, untouched. */
export function Reader({
  surahs,
  place,
}: {
  surahs: Surah[];
  place: QuranPlace;
}) {
  const { translation, translated, size, open, keep } = useFaithStore();
  const juz = 'juz' in place ? place.juz : undefined;
  const surah = 'surah' in place ? surahs[place.surah - 1] : undefined;
  const { answer, again } = useAnswer(
    `${juz ?? ''}/${surah?.number ?? ''}/${translation}`,
    async () => {
      const [ayahs, basmalah] = await Promise.all([
        surah ? askSurah(surah, translation) : askJuz(juz!, translation),
        askBasmalah(),
      ]);
      return { ayahs, basmalah, translation };
    },
  );
  const step = juz ?? surah!.number,
    most = juz ? 30 : surahs.length;
  const go = (n: number) => open(juz ? { juz: n } : { surah: n });
  /** Where the text opens, also in another translation or on the large page. */
  const from = useRef(place.at);

  return (
    <div className="reader" data-size={size}>
      <div className="reader__bar">
        <button onClick={() => open(undefined)} data-testid="quran-list">
          ‹ All surahs
        </button>
        <LargeButton />
      </div>
      <div className="reader__bar">
        <select
          aria-label="Translation"
          value={translated ? translation : 'none'}
          onChange={(e) => {
            from.current = place.at;
            keep(
              e.target.value === 'none'
                ? { translated: false }
                : {
                    translated: true,
                    translation: e.target.value as TranslationId,
                  },
            );
          }}
        >
          {TRANSLATIONS.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
          <option value="none">Arabic only</option>
        </select>
        <button
          aria-label="Smaller text"
          disabled={size === 0}
          onClick={() => keep({ size: size - 1 })}
        >
          A−
        </button>
        <button
          aria-label="Larger text"
          disabled={size === SIZES}
          onClick={() => keep({ size: size + 1 })}
        >
          A+
        </button>
      </div>
      {juz && <h3>Juz {juz}</h3>}
      {RECITATION_ON && surah && <SurahPlayer surah={surah} />}
      <Shown
        answer={answer}
        again={again}
        what={surah ? `Surah ${surah.name_english}` : `Juz ${juz}`}
      >
        {(text) => (
          <Ayahs
            surahs={surahs}
            {...text}
            translated={translated}
            size={size}
            from={from.current}
          />
        )}
      </Shown>
      <div className="reader__bar">
        <button disabled={step === 1} onClick={() => go(step - 1)}>
          ‹ {juz ? `Juz ${step - 1}` : surahs[step - 2]?.name_english}
        </button>
        <button disabled={step === most} onClick={() => go(step + 1)}>
          {juz ? `Juz ${step + 1}` : surahs[step]?.name_english} ›
        </button>
      </div>
      <QuranCredit />
    </div>
  );
}

const DIGITS = '٠١٢٣٤٥٦٧٨٩';
/** The end mark of an ayah with its number inside (the typeface draws the ring around it). */
const endMark = (n: number) =>
  `\u06dd${[...String(n)].map((d) => DIGITS[Number(d)]).join('')}`;

/** Remembered: the last place changes while one reads, the text does not. */
const Ayahs = memo(function Ayahs({
  surahs,
  ayahs,
  basmalah,
  translation,
  translated,
  size,
  from,
}: {
  surahs: Surah[];
  ayahs: Ayah[];
  basmalah: string;
  translation: TranslationId;
  translated: boolean;
  size: number;
  from: string | undefined;
}) {
  const marks = useFaithStore((s) => s.marks);
  const heard = useFaithStore((s) => s.heard);
  const toggleMark = useFaithStore((s) => s.toggleMark);
  const root = useRef<HTMLDivElement>(null);
  const looks = `${translated} ${size}`;
  const opened = useRef(looks);

  // Opens at the bookmark or the last place, otherwise at the top; and stays at
  // the same ayah when the text grows or its translation goes.
  useEffect(() => {
    const at =
      opened.current === looks ? from : useFaithStore.getState().place?.at;
    const box = root.current!;
    const target =
      at && at !== ayahs[0]!.key
        ? box.querySelector(`[data-ayah="${at}"]`)
        : box.closest('.reader');
    target?.scrollIntoView({ block: 'start' });
    // Only then: `from` is where it opened, not where one is now.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [looks]);

  // The first ayah in sight is the last place.
  useEffect(() => {
    const seen = new Set<string>();
    let timer = 0;
    const order = new Map(ayahs.map((a, i) => [a.key, i]));
    const watch = new IntersectionObserver((entries) => {
      for (const e of entries) {
        const { ayah } = (e.target as HTMLElement).dataset;
        if (e.isIntersecting) seen.add(ayah!);
        else seen.delete(ayah!);
      }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        let first: string | undefined;
        for (const k of seen)
          if (first === undefined || order.get(k)! < order.get(first)!)
            first = k;
        const { place, last, open, keep } = useFaithStore.getState();
        if (!first || !place) return;
        if (first === place.at) {
          if (last !== first) keep({ last: first });
          return;
        }
        open({ ...place, at: first });
        keep({ last: first });
      }, 400);
    });
    root
      .current!.querySelectorAll('[data-ayah]')
      .forEach((el) => watch.observe(el));
    return () => {
      window.clearTimeout(timer);
      watch.disconnect();
    };
  }, [ayahs]);

  // While listening, the ayah that is heard stays in sight.
  const heardKey = heard && `${heard.surah}:${heard.ayah}`;
  useEffect(() => {
    if (!heardKey) return;
    root.current
      ?.querySelector(`[data-ayah="${heardKey}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [heardKey]);

  return (
    <div
      ref={root}
      className={translated ? 'ayahs' : 'ayahs ayahs--page'}
      data-testid="ayahs"
      dir="rtl"
    >
      {ayahs.map((a) => {
        const [s, n] = partsOf(a.key);
        const marked = marks.includes(a.key);
        return (
          <Fragment key={a.key}>
            {n === 1 && (
              <SurahHead surah={surahs[s - 1]!} basmalah={basmalah} />
            )}
            <div
              className={a.key === heardKey ? 'ayah ayah--heard' : 'ayah'}
              data-ayah={a.key}
            >
              <p className="arabic" lang="ar">
                <span className="ayah__text">{a.arabic}</span>
                {/* A line may break beside a <button>, but not here: the mark
                    never begins a line without its ayah. */}
                {'\u00a0'}
                <span
                  role="button"
                  tabIndex={0}
                  className="ayah__end"
                  aria-pressed={marked}
                  aria-label={`Bookmark ${surahs[s - 1]!.name_english}, ayah ${n}`}
                  title={marked ? 'Remove the bookmark' : 'Keep this place'}
                  onClick={() => toggleMark(a.key)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return;
                    e.preventDefault();
                    toggleMark(a.key);
                  }}
                >
                  {endMark(n)}
                </span>{' '}
              </p>
              {translated && (
                <Translation id={translation}>{a.translation}</Translation>
              )}
            </div>
          </Fragment>
        );
      })}
    </div>
  );
});

/** Name of the surah, and the Basmalah where the source sets it before the first ayah (it is ayah 1 of Al-Fatihah, and At-Tawbah has none). */
function SurahHead({ surah, basmalah }: { surah: Surah; basmalah: string }) {
  return (
    <header className="surah-head" data-testid={`surah-${surah.number}`}>
      <h3 lang="ar">{surah.name_arabic}</h3>
      <p dir="ltr">
        {surah.number}. {surah.name_english} · {surah.name_translation} ·{' '}
        {surah.revelation_place === 'makkah' ? 'Makkah' : 'Madinah'} ·{' '}
        {surah.verses_count} ayahs
      </p>
      {surah.bismillah_pre && (
        <p className="arabic basmalah" lang="ar" data-testid="basmalah">
          {basmalah}
        </p>
      )}
    </header>
  );
}
