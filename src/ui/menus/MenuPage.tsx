import type { ReactNode } from 'react';
import { useSide } from '../side';
import { useBack } from './use-back';
import './menus.css';

// One page of the menus: a glass card at the left with the parts of the page beside
// a list, and free sight at the right, where a line (or a picture) says more about
// what is chosen. Settings, controls, credits and games are this page.

export interface Part {
  id: string;
  title: string;
}

export function MenuPage({
  title,
  back,
  parts,
  part,
  pick,
  foot,
  aside,
  veil = false,
  className = '',
  children,
}: {
  title: string;
  back: () => void;
  /** The parts of the page, at the left of the list. */
  parts?: readonly Part[];
  part?: string;
  pick?: (id: string) => void;
  /** Beside "Back". */
  foot?: ReactNode;
  /** In the free half. */
  aside?: ReactNode;
  /** The game behind is blurred; otherwise one looks at it. */
  veil?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const page = useSide<HTMLElement>('fade', 140);
  useBack(back);
  return (
    <section
      ref={page}
      className={`page${veil ? ' page--veil' : ''} ${className}`}
      role="dialog"
      aria-label={title}
    >
      <div className="page__card glass">
        <h2>{title}</h2>
        <div className="page__body">
          {parts && (
            <nav className="page__parts" aria-label={`Parts of ${title}`}>
              {parts.map((p) => (
                <button
                  key={p.id}
                  aria-current={p.id === part}
                  onClick={() => pick?.(p.id)}
                >
                  {p.title}
                </button>
              ))}
            </nav>
          )}
          {children}
        </div>
        <footer className="page__foot">
          <button aria-label="Back" data-sound="back" onClick={back}>
            Back <kbd aria-hidden>Esc</kbd>
          </button>
          {foot}
        </footer>
      </div>
      {aside && <aside className="page__aside">{aside}</aside>}
    </section>
  );
}
