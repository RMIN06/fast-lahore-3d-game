import { useState } from 'react';
import { askDuas } from '../../../systems/quran';
import type { Duas } from '../../../systems/quran';
import { Calm, Shown } from '../quran/parts';
import { arabicFont, useAnswer } from '../quran/use-answer';

/** Duas with their place in the Quran or the books of hadith, as the source gives them. */
export default function DuasApp() {
  const { answer, again } = useAnswer('duas', async () => {
    const [duas] = await Promise.all([askDuas(), arabicFont()]);
    return duas;
  });
  return (
    <Calm testId="duas-app">
      <Shown answer={answer} again={again} what="The duas">
        {(all) => <Browse all={all} />}
      </Shown>
    </Calm>
  );
}

function Browse({ all }: { all: Duas }) {
  const [open, setOpen] = useState<string>();
  const category = all.categories.find((c) => c.id === open);
  const credit = (
    <p className="faith__credit">
      Words, translations and references from{' '}
      <a href="https://ummahapi.com" target="_blank" rel="noreferrer">
        UmmahAPI
      </a>
      , shown unchanged. Only duas with a named reference are listed. For
      questions, ask someone of knowledge.
    </p>
  );
  if (!category)
    return (
      <>
        <ul className="dua-kinds" data-testid="dua-kinds">
          {all.categories
            .map((c) => ({
              ...c,
              count: all.duas.filter((d) => d.category === c.id).length,
            }))
            .filter((c) => c.count)
            .map((c) => (
              <li key={c.id}>
                <button onClick={() => setOpen(c.id)}>
                  {c.name} <small>{c.count}</small>
                </button>
              </li>
            ))}
        </ul>
        {credit}
      </>
    );
  return (
    <>
      <div className="reader__bar">
        <button onClick={() => setOpen(undefined)}>‹ All duas</button>
      </div>
      <h3>{category.name}</h3>
      {all.duas
        .filter((d) => d.category === category.id)
        .map((d) => (
          <article key={d.id} className="quran-card" data-testid="dua">
            <strong>{d.title}</strong>
            <p className="arabic" lang="ar" dir="rtl">
              {d.arabic}
            </p>
            <p className="translation" lang="en">
              {d.translation}
            </p>
            {d.repeat > 1 && <p>Said {d.repeat} times.</p>}
            <small>{d.reference}</small>
            {d.note && <p className="dua-note">{d.note}</p>}
          </article>
        ))}
      {credit}
    </>
  );
}
