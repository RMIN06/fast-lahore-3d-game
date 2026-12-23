import type { ReactNode } from 'react';
import { useFaithStore } from '../../../state/faith-store';
import { translationOf } from '../../../systems/quran';
import type { TranslationId } from '../../../systems/quran';
import type { Answer } from './use-answer';
import fontLicence from './font/OFL.txt?url';
import './faith.css';

// Small parts the Quran, prayer, dua and tasbeeh apps share.

/** Frame of these apps. `data-sound=""` keeps the interface clicks out of them. */
export function Calm({
  children,
  testId,
}: {
  children: ReactNode;
  testId: string;
}) {
  return (
    <div className="faith" data-sound="" data-testid={testId}>
      {children}
    </div>
  );
}

/** Waiting, a plain message when the source cannot be reached, or the answer. */
export function Shown<T>({
  answer,
  again,
  what,
  children,
}: {
  answer: Answer<T>;
  again: () => void;
  /** "The Quran", "The duas" */
  what: string;
  children: (value: T) => ReactNode;
}) {
  if (answer.state === 'here') return <>{children(answer.value)}</>;
  if (answer.state === 'wait')
    return (
      <p className="faith__wait" role="status">
        Opening…
      </p>
    );
  return (
    <div className="faith__offline" role="alert" data-testid="faith-offline">
      <strong>{what} could not be loaded.</strong>
      <p>
        The text comes from the internet and is only shown when all of it has
        arrived. Check your connection, then try again.
      </p>
      <button onClick={again}>Try again</button>
    </div>
  );
}

export function Choice({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="faith__choice">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
    </label>
  );
}

const Out = ({ to, children }: { to: string; children: string }) => (
  <a href={to} target="_blank" rel="noreferrer">
    {children}
  </a>
);

/** The credit the sources ask for, always in sight under their text. */
export const QuranCredit = () => (
  <p className="faith__credit" data-testid="quran-credit">
    Quran text from <Out to="https://tanzil.net">Tanzil.net</Out> (CC BY 3.0),
    shown unchanged. Translations via{' '}
    <Out to="https://quran.com">quran.com</Out>. Both through{' '}
    <Out to="https://ummahapi.com">UmmahAPI</Out>. Typeface{' '}
    <Out to={fontLicence}>Amiri Quran</Out>.
  </p>
);

/** Over the whole screen, or on the phone. Putting the phone away ends the large page (src/ui/FaithNotes.tsx). */
export function LargeButton() {
  const large = useFaithStore((s) => s.large);
  return (
    <button
      data-testid="quran-large"
      onClick={() => useFaithStore.setState({ large: !large })}
    >
      {large ? 'Back to the phone' : 'Large page'}
    </button>
  );
}

export function Translation({
  id,
  children,
}: {
  id: TranslationId;
  children: string;
}) {
  const { lang } = translationOf(id);
  return (
    <p
      className={`translation translation--${lang}`}
      lang={lang}
      dir={lang === 'ur' ? 'rtl' : 'ltr'}
    >
      {children}
    </p>
  );
}
