// The small sign beside a DC notice says what it was for, without words. From the
// words of the reason; what nobody knows gets the plain one. Pure.

export type ReasonSign =
  | 'paper'
  | 'phone'
  | 'noise'
  | 'whisper'
  | 'car'
  | 'fight'
  | 'button'
  | 'plain';

const WORDS: readonly (readonly [ReasonSign, RegExp])[] = [
  ['paper', /\bpaper|\bplane\b|\bthrew|\bthrow/i],
  ['phone', /\bphone|\bmobile|\bcall(ed)?\b|\btext(ed|ing)?\b/i],
  ['whisper', /\bwhisper|\bquiz|\bexam|\bcheat|\bcopied|\bcopy/i],
  ['noise', /\bshout|\bnois|\bloud|\blibrary|\bquiet/i],
  ['car', /\bcar\b|\bdrove|\bdriv|\bcrash|\bbike|\bhorn|\bran over/i],
  ['fight', /\bfight|\bfought|\bpunch|\bkick|\bhit\b|\bbeat/i],
  ['button', /\bbutton|\bon air|\bradio|\bblamed/i],
];

export function reasonSign(reason: string): ReasonSign {
  for (const [sign, words] of WORDS) if (words.test(reason)) return sign;
  return 'plain';
}
