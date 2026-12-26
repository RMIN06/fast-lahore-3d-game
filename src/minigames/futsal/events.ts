import type { RestartKind, Team } from './rules';

// Everything worth a word in a match, as it happens. The screen writes it, the
// players react to it, and commentators can listen to the same list.

/** How a ball was hit. */
export type Kicked =
  | 'laces'
  | 'placed'
  | 'poke'
  | 'volley'
  | 'header'
  | 'inside'
  | 'outside'
  | 'chip'
  | 'heel';
export type SaveKind = 'catch' | 'parry' | 'punch' | 'legs';
/** Why your own shot or tackle was good or bad. */
export type Verdict =
  'perfect' | 'soft' | 'hard' | 'over' | 'early' | 'late' | 'great' | 'none';

/** Who: the name on the strip, and whether it is you. */
export interface Who {
  name: string;
  team: Team;
  you: boolean;
  keeper: boolean;
}

export type FutsalEvent =
  | { type: 'walkin' }
  | { type: 'kickoff'; team: Team; half: 1 | 2 | 3 }
  | { type: 'pass'; by: Who; to?: Who | undefined; how: Kicked }
  | { type: 'control'; by: Who; from?: Who | undefined }
  | { type: 'shot'; by: Who; how: Kicked; metres: number; verdict: Verdict }
  | { type: 'save'; by: Who; from?: Who | undefined; how: SaveKind }
  | { type: 'block'; by: Who; from: Who }
  | { type: 'miss'; by: Who; way: 'over' | 'wide' | 'post' }
  | { type: 'tackle'; by: Who; from: Who; slide: boolean }
  | { type: 'missed-tackle'; by: Who; verdict: Verdict }
  | { type: 'feint'; by: Who; past?: Who | undefined }
  | { type: 'foul'; by: Who; on: Who }
  | { type: 'restart'; kind: RestartKind; team: Team }
  | { type: 'four-seconds'; team: Team }
  | {
      type: 'goal';
      team: Team;
      by?: Who | undefined;
      /** Who gave the last pass. */
      pass?: Who | undefined;
      own: boolean;
      how?: Kicked | undefined;
      metres?: number | undefined;
      score: readonly [number, number];
    }
  | { type: 'halftime'; score: readonly [number, number] }
  | { type: 'golden-goal' }
  | { type: 'last-seconds'; left: number }
  | {
      type: 'full-time';
      score: readonly [number, number];
      shootout: boolean;
    };

export interface Said {
  word: string;
  sub?: string;
  tone: 'plain' | 'good' | 'bad';
}

/** Two to five words about what you have just done; nothing for the others. */
export function feedback(e: FutsalEvent): Said | undefined {
  switch (e.type) {
    case 'shot':
      if (!e.by.you) return undefined;
      if (e.how === 'header') return { word: 'Header!', tone: 'good' };
      if (e.how === 'volley') return { word: 'Volley!', tone: 'good' };
      if (e.verdict === 'perfect')
        return { word: 'Perfect power', tone: 'good' };
      if (e.verdict === 'soft') return { word: 'Too soft', tone: 'bad' };
      if (e.verdict === 'hard') return { word: 'A bit too hard', tone: 'bad' };
      if (e.verdict === 'over')
        return { word: 'Too hard', sub: 'It flies over the bar', tone: 'bad' };
      return undefined;
    case 'save':
      return e.from?.you
        ? { word: 'Saved', sub: `${e.by.name} was there`, tone: 'bad' }
        : e.by.team === 0
          ? { word: 'What a save!', sub: e.by.name, tone: 'good' }
          : undefined;
    case 'block':
      return e.from.you
        ? { word: 'Blocked', sub: `by ${e.by.name}`, tone: 'bad' }
        : e.by.you
          ? { word: 'Good block!', tone: 'good' }
          : undefined;
    case 'miss':
      if (e.way === 'post') return { word: 'Off the post!', tone: 'plain' };
      return e.by.you
        ? { word: e.way === 'over' ? 'Over the bar' : 'Just wide', tone: 'bad' }
        : undefined;
    case 'tackle':
      if (e.by.you)
        return {
          word: e.slide ? 'Great slide!' : 'Great timing!',
          sub: `The ball is yours`,
          tone: 'good',
        };
      return e.from.you
        ? { word: `${e.by.name} took it`, sub: 'Pass earlier', tone: 'bad' }
        : undefined;
    case 'missed-tackle':
      if (!e.by.you) return undefined;
      if (e.verdict === 'early')
        return { word: 'Too early', sub: 'Come nearer first', tone: 'bad' };
      return { word: 'Too late', tone: 'bad' };
    case 'feint':
      if (!e.by.you) return undefined;
      return e.past
        ? { word: `${e.past.name} is beaten!`, tone: 'good' }
        : { word: 'He did not fall for it', tone: 'plain' };
    case 'foul':
      if (e.by.you)
        return { word: 'Foul', sub: 'You hit the man first', tone: 'bad' };
      return e.on.you
        ? { word: 'Free kick', sub: `${e.by.name} fouled you`, tone: 'plain' }
        : undefined;
    default:
      return undefined;
  }
}
