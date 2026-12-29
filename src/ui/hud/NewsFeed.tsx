import { useEffect, useState } from 'react';
import { useTaskStore } from '../../state/task-store';
import { plainNames } from '../plain-names';
import type { FeedSign } from './feed';
import { going, nextLook, swept } from './feed';
import { FeedMark } from './signs';
import { tell, useHudStore } from './store';

// The news, at the right edge under the notices: a task that is done, a quiet
// zone, a friend who comes. A line that is said again counts up.

const signOf = (text: string): FeedSign =>
  /complete|done\b|well done|won\b|saved|found/i.test(text)
    ? 'good'
    : /cannot|can't|locked|closed|not now|too |no /i.test(text)
      ? 'bad'
      : 'note';

export function Feed() {
  const feed = useHudStore((s) => s.feed);
  const notice = useTaskStore((s) => s.notice);
  const [, look] = useState(0);
  // What the game says in short goes here.
  useEffect(() => {
    if (!notice) return;
    const text = plainNames(notice.text);
    // Long lines need longer to read.
    tell(text, signOf(text), 3500 + Math.max(0, text.length - 40) * 45);
  }, [notice]);
  useEffect(() => {
    const now = performance.now();
    const wait = nextLook(feed, now);
    if (wait === undefined) return;
    const timer = window.setTimeout(() => {
      const then = performance.now();
      const left = swept(useHudStore.getState().feed, then);
      if (left.length !== useHudStore.getState().feed.length)
        useHudStore.setState({ feed: left });
      look((n) => n + 1);
    }, wait + 16);
    return () => window.clearTimeout(timer);
  });
  const now = performance.now();
  return (
    <ul
      className="feed task-notice"
      role="status"
      aria-label="News"
      data-testid="task-notice"
    >
      {feed.map((line) => (
        <li
          key={line.id}
          className={`feed__line${going(line, now) ? ' is-going' : ''}`}
          data-sign={line.sign}
        >
          <FeedMark sign={line.sign} />
          <span>{line.text}</span>
          {line.count > 1 && (
            <b key={line.count} className="feed__count">
              <span className="gone"> </span>×{line.count}
            </b>
          )}
        </li>
      ))}
    </ul>
  );
}
