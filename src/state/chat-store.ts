import { create } from 'zustand';
import { pickTalk, typingTime } from '../systems/class-chat';
import type { Classmate, Line, Moment, Reply } from '../systems/class-chat';
import { playSound } from '../systems/audio-events';
import { gameClock } from './clock-store';

// The class group: what has been written this session, who is typing, and what
// one can answer. Nothing is saved.

export interface ChatMessage {
  id: number;
  /** Undefined: the player. */
  from: Classmate | undefined;
  text: string;
  /** Game clock, "10:20". */
  time: string;
}
/** Quiet between two talks (real ms); the first comes soon after the start. */
const FIRST_MS = 40_000,
  QUIET_MS = 170_000;
const MOST = 80;

interface ChatState {
  log: readonly ChatMessage[];
  unread: number;
  /** No signs and sounds outside the app. */
  muted: boolean;
  typing: Classmate | undefined;
  replies: readonly Reply[];
  /** The chat is on the screen: nothing counts as unread. */
  open: boolean;
  setOpen: (open: boolean) => void;
  answer: (reply: Reply) => void;
  /** Starts a talk when there is a reason and it was quiet long enough. */
  look: (moment: Moment, now?: number) => boolean;
  reset: () => void;
}

let timer: ReturnType<typeof setTimeout> | undefined;
let next = 1;
let quietUntil = 0;
const said = new Set<string>();
let saidOn = -1;

export const useChatStore = create<ChatState>((set, get) => {
  const write = (from: Classmate | undefined, text: string) =>
    set((s) => ({
      log: [
        ...s.log.slice(1 - MOST),
        {
          id: next++,
          from,
          text,
          time: gameClock.label().split(' ')[1] ?? '',
        },
      ],
      typing: undefined,
      unread: from && !s.open ? s.unread + 1 : s.unread,
    }));
  /** Lines come one after the other, each typed first. */
  const say = (lines: readonly Line[], then?: () => void, first = true) => {
    const [line, ...rest] = lines;
    if (!line) return then?.();
    const [who, text] = line;
    timer = setTimeout(() => {
      set({ typing: who });
      timer = setTimeout(
        () => {
          write(who, text);
          const { muted, open } = get();
          // In the pocket it buzzes once, not for every line.
          if (open || (first && !muted))
            playSound('phone-message', { strength: 0.35 });
          say(rest, then, false);
        },
        typingTime(text) * 1000,
      );
    }, 450);
  };
  return {
    log: [],
    unread: 0,
    muted: false,
    typing: undefined,
    replies: [],
    open: false,
    setOpen: (open) => set((s) => ({ open, unread: open ? 0 : s.unread })),
    answer: (reply) => {
      if (!get().replies.includes(reply)) return;
      set({ replies: [] });
      write(undefined, reply.text);
      quietUntil = Date.now() + QUIET_MS;
      if (reply.then) say(reply.then);
    },
    look: (moment, now = Date.now()) => {
      quietUntil ||= now + FIRST_MS;
      if (now < quietUntil || get().typing) return false;
      if (saidOn !== moment.day) {
        said.clear();
        saidOn = moment.day;
      }
      const talk = pickTalk(moment, said);
      if (!talk) return false;
      said.add(talk.id);
      quietUntil = now + QUIET_MS;
      clearTimeout(timer);
      set({ replies: [] });
      say(talk.lines, () => set({ replies: talk.replies ?? [] }));
      return true;
    },
    reset: () => {
      clearTimeout(timer);
      said.clear();
      quietUntil = 0;
      set({ log: [], unread: 0, typing: undefined, replies: [], open: false });
    },
  };
});
