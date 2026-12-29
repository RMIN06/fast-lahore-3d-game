import { isRollNumber } from '../net/notes';

// What may not be said in the open chat. Only the lobby server has this list; it
// never travels to the players. It catches the usual words and the usual tricks,
// not everything: for the rest there are "mute" and "report" (docs/LOBBY.md).

/** One spelling for many: small letters, no signs over them, no doubled letters. */
const fold = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/[\p{M}\p{Cf}ـ]/gu, '')
    .toLowerCase()
    .replace(/[013457@$!]/g, (c) => LOOKS_LIKE[c]!)
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[ھةۃ]/g, 'ہ')
    .replace(/(.)\1+/gu, '$1');
const LOOKS_LIKE: Record<string, string> = {
  0: 'o',
  1: 'i',
  3: 'e',
  4: 'a',
  5: 's',
  7: 't',
  '@': 'a',
  $: 's',
  '!': 'i',
};
const list = (words: string) => words.trim().split(/\s+/).map(fold);

/** Bad however the word goes on. */
const BEGINS = list(`
  fuck fuk motherfuck shit bullshit bitch asshole arsehole bastard slut whore
  cunt nigger nigga faggot porn rapist wank dickhead
  madarchod madarchot maderchod behenchod behnchod bhenchod bhanchod benchod
  haramzad haramkhor harami kanjar gashti randibaz bhosd bhosri
  phudi phuddi
  مادرچود بہنچود بھینچود بہنچوت حرامزاد حرامی کنجر گشتی چوتیا پھدی بھوسڑ
`);
/** Folded it would be "as". */
const RAW = /(?<![\p{L}\d])[a@4][s$5]{2,}(?![\p{L}\d])/iu;
/** Bad only as the whole word: "class", "chuttiyan" (holidays) and "ganda" are not. */
const WHOLE = new Set(
  list(`
  arse dick cock pussy sex sexy rape fag bc mc mf wtf stfu
  chut chutiya chutia chutya chutiye chutiyay lund lun lauda laude gand gaand gandu
  randi tatti bharwa bharwe bsdk mkc bkl
  رنڈی گانڈ گانڈو لنڈ لوڑا لوڑے چوت بھڑوا بھڑوے ٹٹی
`),
);

const bad = (word: string) =>
  WHOLE.has(word) || BEGINS.some((b) => word.startsWith(b));

export function hasBadWord(text: string): boolean {
  if (RAW.test(text.normalize('NFKC'))) return true;
  const words = fold(text)
    .split(/[^\p{L}]+/u)
    .filter(Boolean);
  // "f u c k" and "f.u.c.k": letters that stand alone are read together.
  let alone = '';
  for (const [i, word] of words.entries()) {
    if (bad(word)) return true;
    // "madar chod"
    const next = words[i + 1];
    if (next && BEGINS.some((b) => b.length > 5 && word + next === b))
      return true;
    alone = [...word].length === 1 ? alone + word : '';
    if ([...alone].some((_, k) => k + 3 <= alone.length && bad(alone.slice(k))))
      return true;
  }
  return false;
}

const ENDS =
  'com|net|org|pk|io|gg|me|tv|co|app|dev|xyz|info|link|site|online|shop|ly|be|gl|in|uk|edu|gov|ru|cn|top|club|live|store|ai|to';
const LINK = new RegExp(
  [
    ':\\/\\/|\\bwww\\b|\\S@\\S|\\bdiscord\\s*\\.?\\s*gg',
    `[\\p{L}\\d-]\\.(?:${ENDS})(?![\\p{L}\\d])`,
    // Pulled apart, only with the usual ends: "Come. In the hall" is no link.
    '[\\p{L}\\d-]\\s*(?:\\.|\\(?\\bdot\\b\\)?)\\s*(?:com|net|org|pk|gg)(?![\\p{L}\\d])',
  ].join('|'),
  'iu',
);
/** Links, e-mail addresses, telephone numbers and roll numbers. */
export const hasAddress = (text: string): boolean => {
  const t = text.normalize('NFKC');
  return (
    LINK.test(t) ||
    isRollNumber(t) ||
    // Seven digits or more, also with something small between them.
    /(?:\p{Nd}[\s().+_-]*){7,}/u.test(t)
  );
};
/** Nobody here speaks for the game. */
const OFFICE =
  /\b(?:admin|administrator|moderator|mod|owner|official|system|server)\b/i;
export const badName = (name: string) =>
  hasBadWord(name) || hasAddress(name) || OFFICE.test(name.normalize('NFKC'));
