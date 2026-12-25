import { surprise } from '../classroom/games';
import { QuestionGame } from '../rounds-game';
import type { Question } from '../rounds';
import type { MiniGameDef } from '../types';

// Class quiz (GAMEPLAY_SPEC §6–7): five questions from data/minigames.json,
// 20 seconds each, answered with 1–9. Played in a classroom.

export const quiz: MiniGameDef = {
  id: 'quiz',
  title: 'Class quiz',
  modes: [{ id: 'five', label: 'Five questions' }, ...surprise.modes],
  start: (ctx, mode) =>
    mode === 'surprise'
      ? surprise.start(ctx, mode)
      : new QuestionGame(
          ctx,
          (ctx.data as { quiz: Question[] }).quiz,
          5,
          20,
          'answers',
          () => import('../classroom/class-quiz').then((m) => m.startClassQuiz),
        ),
};
