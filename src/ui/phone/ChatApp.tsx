import { useEffect, useRef } from 'react';
import { useChatStore } from '../../state/chat-store';
import { CLASSMATES } from '../../systems/class-chat';

/** "09:13" to minutes. */
const minutes = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/** The class group: bubbles, who is typing, and quick answers. */
export default function ChatApp() {
  const log = useChatStore((s) => s.log);
  const typing = useChatStore((s) => s.typing);
  const replies = useChatStore((s) => s.replies);
  const answer = useChatStore((s) => s.answer);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    useChatStore.getState().setOpen(true);
    return () => useChatStore.getState().setOpen(false);
  }, []);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [log, typing, replies]);
  // 1, 2 … answer, like in a talk with a teacher.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
      const reply = n && replies[Number(n) - 1];
      if (reply && !e.repeat) answer(reply);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [replies, answer]);
  return (
    <div className="chat">
      <p className="chat__who">
        {Object.values(CLASSMATES)
          .map((c) => c.name.replace(' (CR)', ''))
          .join(', ')}
        , you
      </p>
      <ol className="chat__log" aria-live="polite" data-testid="chat-log">
        {!log.length && !typing && (
          <li className="chat__none">
            Nobody has written yet. They will: before class, when it rains, when
            they are hungry.
          </li>
        )}
        {log.map((m, i) => {
          const who = m.from && CLASSMATES[m.from];
          const above = log[i - 1];
          const goesOn =
            above !== undefined &&
            above.from === m.from &&
            minutes(m.time) - minutes(above.time) < 15;
          return (
            <li
              key={m.id}
              className={`${who ? '' : 'is-mine'}${goesOn ? ' goes-on' : ''}`}
            >
              {who && !goesOn && (
                <i style={{ backgroundColor: who.color }} aria-hidden>
                  {who.name[0]}
                </i>
              )}
              <p className={`bubble${who ? '' : ' bubble--mine'}`}>
                {who && !goesOn && <strong>{who.name}</strong>}
                {m.text}
                <small>{m.time}</small>
              </p>
            </li>
          );
        })}
        {typing && (
          <li className="chat__typing">
            <i
              style={{ backgroundColor: CLASSMATES[typing].color }}
              aria-hidden
            >
              {CLASSMATES[typing].name[0]}
            </i>
            <p
              className="bubble"
              aria-label={`${CLASSMATES[typing].name} is typing`}
            >
              <b />
              <b />
              <b />
            </p>
          </li>
        )}
      </ol>
      {replies.length > 0 && (
        <div className="chat__replies">
          {replies.map((r, i) => (
            <button
              key={r.text}
              data-testid={`chat-reply-${i}`}
              onClick={() => answer(r)}
            >
              <kbd>{i + 1}</kbd> {r.text}
            </button>
          ))}
        </div>
      )}
      <div ref={end} />
    </div>
  );
}
