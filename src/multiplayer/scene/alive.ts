import type { ActName } from '../../realism/acts';
import type { PhraseId, PoseState } from '../protocol';

// Small things that make a friend look alive. Nothing of this goes over the line:
// every page does it from what it knows already.

/** Both hands of a greeting are done by then (ms). */
const ACT_MS = 3500;
/** Farther away one waves with the whole arm (m). */
const FAR = 7;

/** What the body does with a ready phrase. Never a handshake: that needs two who want it. */
export function actOf(
  phrase: PhraseId,
  /** Since it was said (ms). */
  age: number,
  far: number,
): ActName | undefined {
  if (age > ACT_MS) return undefined;
  switch (phrase) {
    case 'salam':
    case 'bye':
    case 'come':
    case 'follow':
    case 'wait':
      return far > FAR ? 'social.waveFar' : 'social.waveNear';
    case 'wasalam':
    case 'thanks':
      return 'social.heart';
    case 'yes':
      return 'social.nod';
    default:
      return undefined;
  }
}

/** Near enough to look at each other (m). */
const TOGETHER = 6,
  BESIDE = 2.6;

/** Whom somebody looks at; undefined: ahead, as he walks. */
export function looksAt(o: {
  state: PoseState;
  /** He speaks, or has just said something. */
  talks: boolean;
  /** How far you are from him, and the friend who talks (m). */
  toYou: number;
  toTalker: number;
}): 'you' | 'talker' | undefined {
  if (o.state !== 'idle' && o.state !== 'sit' && o.state !== 'walk')
    return undefined;
  if (o.talks) return o.toYou < 2 * TOGETHER ? 'you' : undefined;
  if (o.toTalker < TOGETHER) return 'talker';
  return o.state !== 'walk' && o.toYou < BESIDE ? 'you' : undefined;
}
