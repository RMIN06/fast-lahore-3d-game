import { useEffect, useRef, useState } from 'react';
import { CHAT_LENGTH } from '../net/notes';
import { useMiniGameStore } from '../../state/minigame-store';
import { useFriendsStore } from '../open';
import { useSideStore } from '../side';
import { useRoomStore } from '../store';
import { useVoiceStore } from '../voice/store';
import { colourOf } from './colours';
import { useFreeMouse } from './mouse';
import { LINE_MS, linesShown } from './talk-rules';
import { written } from './typing';
import { useFreePlace } from './use-free-place';

// What friends say, typed or as a ready phrase, in one list; and the line to
// type in. Nothing of it is kept.

export function Talk() {
  const chat = useSideStore((s) => s.chat);
  const muted = useVoiceStore((s) => s.muted);
  const typing = useFriendsStore((s) => s.typing);
  const you = useRoomStore((s) => s.you);
  const playing = useMiniGameStore((s) => Boolean(s.active));
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [now, setNow] = useState(() => performance.now());
  const lines = linesShown(chat, muted, now, typing);
  const next = typing ? undefined : lines[0]?.at;
  useEffect(() => {
    if (next === undefined) return;
    const timer = window.setTimeout(
      () => setNow(performance.now()),
      Math.max(0, next + LINE_MS - performance.now()) + 20,
    );
    return () => window.clearTimeout(timer);
  }, [next, chat]);
  // After the line was open the old lines go at once.
  useEffect(() => setNow(performance.now()), [typing]);
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [lines.length, typing]);
  useFreePlace(
    box,
    playing && (typing || lines.length > 0),
    `${typing} ${lines.at(-1)?.key}`,
  );
  return (
    <div ref={box} className="talk" data-open={typing}>
      <div
        ref={list}
        className="talk__lines"
        role="log"
        aria-label="What friends say"
        data-testid="friends-said"
      >
        {lines.map((l) => (
          <p className="friends-line" key={l.key}>
            <b style={{ color: colourOf(l.from) }}>
              {l.from === you ? 'You' : l.name}:
            </b>{' '}
            {l.text}
            {l.unsent && <i> not sent</i>}
          </p>
        ))}
      </div>
      {typing && <Line />}
    </div>
  );
}

function Line() {
  useFreeMouse();
  return (
    <label className="talk__type">
      <span className="gone">Write to your friends</span>
      <input
        ref={(el) => {
          written.field = el;
          if (el && document.activeElement !== el) el.focus();
        }}
        defaultValue={written.draft}
        maxLength={CHAT_LENGTH}
        placeholder="Write to your friends"
        autoComplete="off"
        data-testid="chat-line"
        onChange={(e) => {
          written.draft = e.target.value;
        }}
      />
      <small>
        <kbd>Enter</kbd> send <kbd>Esc</kbd> close
      </small>
    </label>
  );
}
