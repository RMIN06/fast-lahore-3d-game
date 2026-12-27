import { describe, expect, it } from 'vitest';
import { capsOf, parseHelp, rowsOf } from './keys-parse';

const labels = (name: string) =>
  capsOf(name)
    .caps.map(
      ({ cap, join }) =>
        (join ?? '') +
        (cap.kind === 'key'
          ? cap.label
          : cap.kind === 'mouse'
            ? `<${cap.part}>`
            : cap.labels.join('')),
    )
    .join(' ');

describe('capsOf', () => {
  it.each([
    ['E', 'E'],
    ['W A S D', 'WASD'],
    ['WASD', 'WASD'],
    ['A D', 'A D'],
    ['A / D', 'A /D'],
    ['W + Shift', 'W +Shift'],
    ['W or click', 'W /<left>'],
    ['S or right click', 'S /<right>'],
    ['Click or E', '<left> /E'],
    ['Mouse', '<move>'],
    ['Wheel', '<wheel>'],
    ['1 2 3', '1 2 3'],
    ['1 – 4', '1 –4'],
    ['↑ ↓ E', '↑ ↓ E'],
    ['Z … M', 'Z –M'],
    ['Esc', 'Esc'],
    ['Red button', 'Red button'],
  ])('%s', (name, want) => expect(labels(name)).toBe(want));

  it('knows what is held and what is let go', () => {
    expect(capsOf('Hold E')).toMatchObject({ hold: true, release: false });
    expect(labels('Hold E')).toBe('E');
    expect(capsOf('F (hold)').hold).toBe(true);
    expect(labels('F (hold)')).toBe('F');
    expect(labels('Hold')).toBe('<left>');
    expect(labels('Hold click')).toBe('<left>');
    expect(labels('hold the mouse')).toBe('<left>');
    expect(capsOf('Let go').release).toBe(true);
  });

  it('gives the codes that press a cap', () => {
    expect(capsOf('1–4').caps[0]!.cap.codes).toEqual([
      'Digit1',
      'Digit2',
      'Digit3',
      'Digit4',
    ]);
    expect(capsOf('Z … M').caps[0]!.cap.codes).toHaveLength(7);
    expect(capsOf('Shift').caps[0]!.cap.codes).toContain('ShiftRight');
    expect(capsOf('Right click').caps[0]!.cap.codes).toEqual(['Mouse2']);
  });
});

describe('rowsOf', () => {
  it('lets go of the key of the line before', () => {
    const rows = rowsOf([
      ['Space', 'hold to throw'],
      ['let go', 'throw'],
    ]);
    expect(rows[1]!.release).toBe(true);
    expect(rows[1]!.caps[0]!.cap.codes).toEqual(['Space']);
  });
  it('keeps two lines of one key apart', () => {
    const ids = rowsOf([
      ['E', 'open'],
      ['E', 'ask'],
    ]).map((r) => r.id);
    expect(new Set(ids).size).toBe(2);
  });
});

describe('parseHelp', () => {
  it.each<[string, [string, string][]]>([
    [
      'Click: shout for Zain · E: ask somebody near you · 1: captions off · Esc: leave',
      [
        ['Click', 'shout for Zain'],
        ['E', 'ask somebody near you'],
        ['1', 'captions off'],
        ['Esc', 'leave'],
      ],
    ],
    [
      'Hold E: put the box down · Shift runs',
      [
        ['Hold E', 'put the box down'],
        ['Shift', 'run'],
      ],
    ],
    [
      'E picks a box up · Shift runs',
      [
        ['E', 'pick a box up'],
        ['Shift', 'run'],
      ],
    ],
    [
      'Shift: run · hold the mouse: umbrella tight · Space: jump over water',
      [
        ['Shift', 'run'],
        ['hold the mouse', 'umbrella tight'],
        ['Space', 'jump over water'],
      ],
    ],
    [
      'Shift: run · follow the arrows to the next ring · Esc: leave',
      [
        ['Shift', 'run'],
        ['Esc', 'leave'],
      ],
    ],
    [
      'A D: turn the nose · W or click: pull · S or right click: give line · Esc: leave',
      [
        ['A D', 'turn the nose'],
        ['W or click', 'pull'],
        ['S or right click', 'give line'],
        ['Esc', 'leave'],
      ],
    ],
    [
      'Click: photo · Wheel or 1 2 3: zoom · E: show the way (−20) · Right click: skip · Esc: leave',
      [
        ['Click', 'photo'],
        ['Wheel or 1 2 3', 'zoom'],
        ['E', 'show the way (−20)'],
        ['Right click', 'skip'],
        ['Esc', 'leave'],
      ],
    ],
    [
      'Mouse or A / D: move your hand · E or click: take the cable',
      [
        ['Mouse or A / D', 'move your hand'],
        ['E or click', 'take the cable'],
      ],
    ],
    [
      'Hold E: pull the cord out · let go: it runs back',
      [
        ['Hold E', 'pull the cord out'],
        ['let go', 'it runs back'],
      ],
    ],
    [
      'Hold E or the mouse button: pull',
      [['Hold E or the mouse button', 'pull']],
    ],
    [
      'Click: look · Hold: do it · Space: kick · S: step back · H: ask your friend',
      [
        ['Click', 'look'],
        ['Hold', 'do it'],
        ['Space', 'kick'],
        ['S', 'step back'],
        ['H', 'ask your friend'],
      ],
    ],
    [
      'Click or drag a piece. Keys: arrows and Enter. Right drag turns the view, wheel zooms. Esc leaves.',
      [
        ['Click or drag', 'drag a piece'],
        ['arrows and Enter', 'the same with keys'],
        ['Right drag', 'turn the view'],
        ['wheel', 'zoom'],
        ['Esc', 'leave'],
      ],
    ],
    [
      'Hold Space, let go to throw · Q put it down',
      [
        ['Hold Space', 'let go to throw'],
        ['Q', 'put it down'],
      ],
    ],
    [
      'F: tackle, with Shift: slide · E: change player',
      [
        ['F', 'tackle'],
        ['F + Shift', 'slide'],
        ['E', 'change player'],
      ],
    ],
    [
      'Tea: Q milk, W leaves, R light, R again pours. 1 to 4 serve. Arrows and Enter work too.',
      [
        ['Q', 'milk'],
        ['W', 'leaves'],
        ['R', 'light'],
        ['R', 'again pours'],
        ['1 to 4', 'serve'],
        ['Arrows and Enter', 'work too'],
      ],
    ],
    [
      'Left click (Space) pushes when the ring closes round the hands. Right button (F) holds while the other one pushes; let go in between, holding makes tired. Esc leaves.',
      [
        ['Left click (Space)', 'push when the ring closes round the hands'],
        ['Right button (F)', 'hold while the other one pushes'],
        ['Esc', 'leave'],
      ],
    ],
    ['Look!', []],
    ['A friend waits for you. I am late.', []],
    ['', []],
  ])('%s', (help, want) => expect(parseHelp(help)).toEqual(want));

  it('takes the long sentence of carrom apart', () => {
    const keys = parseHelp(
      'Drag the striker along your line. Point to aim, hold the button for power, let go to flick. Keys: A D striker, ← → aim, ↑ ↓ power (Shift: finer), Enter flicks. Clear your colour, but win the queen first. Esc leaves.',
    ).map(([k]) => k);
    expect(keys).toEqual(
      expect.arrayContaining(['A D', '← →', '↑ ↓', 'Enter', 'Esc']),
    );
  });
});
