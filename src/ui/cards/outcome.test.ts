import { describe, expect, test } from 'vitest';
import { hasResult, outcomeOf } from './outcome';

const brief = (summary: string, score?: Record<string, number>) => {
  const { feel, head, numbers } = outcomeOf(summary, score);
  return [feel, head, numbers.map((n) => `${n.value} ${n.label}`).join(', ')];
};

describe('the card after a game', () => {
  test.each([
    [
      'You won 7–3 against Hamza',
      { you: 7, them: 3 },
      ['won', 'You won', '7 you, 3 them'],
    ],
    [
      'You lost 2–5',
      { you: 2, them: 5 },
      ['lost', 'You lost', '2 you, 5 them'],
    ],
    ['2–2', { you: 2, them: 2 }, ['level', 'A draw', '2 you, 2 them']],
    [
      'You win 25 : 11',
      { you: 25, other: 11, boards: 1, strokes: 14 },
      ['won', 'You won', '25 you, 11 them, 14 strokes'],
    ],
    // Penalties after a draw: the sentence knows more than the goals.
    [
      '1–1 after the golden goal. You won the shootout 4–3',
      { you: 1, them: 1 },
      ['won', 'You won', '1 you, 1 them'],
    ],
    [
      'Your friends chased it. 24 from 12 balls',
      { runs: 24, balls: 12, theirs: 30, won: 0 },
      ['lost', 'You lost', '24 you, 30 them, 12 balls'],
    ],
    [
      'Checkmate: you lost',
      { played: 1, won: 0, drawn: 0, moves: 31 },
      ['lost', 'You lost', '0 won, 1 played, 31 moves'],
    ],
    [
      'Draw: stalemate',
      { played: 1, won: 0, drawn: 1, moves: 80 },
      ['level', 'A draw', '0 won, 1 played, 80 moves'],
    ],
  ] as const)('%s', (summary, score, want) =>
    expect(brief(summary, score)).toEqual(want),
  );

  test.each([
    [
      '10 of 10 questions right',
      { correct: 10, total: 10 },
      ['won', 'You did it', '10 right, 10 questions'],
    ],
    [
      '4 of 5 free throws',
      { made: 4, attempts: 5, points: 0 },
      ['done', 'Well played', '4 in, 5 throws'],
    ],
    [
      '0 of 5 free throws',
      { made: 0, attempts: 5, points: 0 },
      ['lost', 'Not this time', '0 in, 5 throws'],
    ],
    [
      'The DC office wants to see you',
      { saved: 2, caught: 3, won: 0 },
      ['lost', 'Not this time', '2 courses saved, 3 times caught'],
    ],
    [
      'Present, with 1 seconds to spare',
      { present: 1, spare: 12, stars: 3 },
      ['won', 'You did it', '12 seconds to spare'],
    ],
    ['The game you watched is over.', undefined, ['done', 'Well played', '']],
  ] as const)('alone: %s', (summary, score, want) =>
    expect(brief(summary, score)).toEqual(want),
  );

  test('never more than three numbers', () => {
    const { numbers } = outcomeOf('Rs 1200', {
      rupees: 1200,
      served: 14,
      lost: 2,
      row: 6,
      points: 9,
    });
    expect(numbers).toHaveLength(3);
    expect(numbers[1]).toEqual({ value: '1,200', label: 'rupees' });
  });
});

test('a run that failed is lost; "another time" is no result', () => {
  expect(outcomeOf('Not today: the guards saw you', {})).toMatchObject({
    feel: 'lost',
    head: 'Not this time',
  });
  expect(hasResult('Another time, then.')).toBe(false);
  expect(hasResult('The game could not be loaded. Please try again.')).toBe(
    false,
  );
  expect(hasResult('You won 5–3')).toBe(true);
});
