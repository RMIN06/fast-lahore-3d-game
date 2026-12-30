import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { startNewGame } from './helpers';

// The cards around the games and the page of the tasks (src/ui/cards, menus/TasksPage).

const set = (page: Page, file: string, name: string, state: object) =>
  page.evaluate(
    async ([file, name, state]) => {
      const all = (await import(/* @vite-ignore */ file)) as Record<
        string,
        { setState: (s: object) => void }
      >;
      all[name]!.setState(state);
    },
    [file, name, state] as const,
  );
const GAMES = ['/src/state/minigame-store.ts', 'useMiniGameStore'] as const;

test('choice, result, tasks: keys, state and what is hidden', async ({
  page,
}) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await startNewGame(page);
  const friends = page.getByTestId('friends-button');
  await expect(friends).toBeVisible();

  await test.step('the choice of a place', async () => {
    // Both at once: a moment later the guide looks again what is really here.
    await page.evaluate(async () => {
      const guide = '/src/state/guide-store.ts',
        app = '/src/state/app-store.ts';
      const { useGuideStore } = (await import(
        guide
      )) as typeof import('../src/state/guide-store');
      const { useAppStore } = (await import(
        app
      )) as typeof import('../src/state/app-store');
      useGuideStore.setState({ here: ['chess', 'carrom'] });
      useAppStore.getState().setOverlay('play');
    });
    const card = page.getByTestId('game-chooser');
    await expect(card).toContainText('What do you play?');
    await expect(friends).toBeHidden();
    await expect(page.getByTestId('choose-chess-easy')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(card.locator('.choice__game.is-on')).toContainText('Carrom');
    await page.screenshot({ path: 'test-results/cards-choice.png' });
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
  });

  await test.step('won, lost and left', async () => {
    const last = { id: 'carrom', title: 'Carrom', mode: 'easy' };
    const card = page.getByTestId('mg-result');
    await set(page, ...GAMES, {
      last: {
        ...last,
        finished: true,
        summary: 'You win, 25 : 11',
        score: { you: 25, other: 11 },
      },
    });
    await expect(card).toHaveAttribute('data-feel', 'won');
    await expect(card.getByRole('heading')).toHaveText('You won');
    await expect(friends).toBeHidden();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(card).toBeHidden();
    await set(page, ...GAMES, {
      last: { ...last, finished: false, summary: '' },
    });
    await expect(card).toContainText('You left the game.');
    await expect(friends).toBeVisible();
    await expect(card).toBeHidden({ timeout: 8000 });
  });

  await test.step('the friends button never covers the task', async () => {
    await page.evaluate(async () => {
      const app = '/src/state/app-store.ts',
        tasks = '/src/state/task-store.ts';
      const { useAppStore } = (await import(
        app
      )) as typeof import('../src/state/app-store');
      const { useTaskStore } = (await import(
        tasks
      )) as typeof import('../src/state/task-store');
      useAppStore.getState().setSettings({ hudScale: 1.5 });
      const { engine, timetable, bump } = useTaskStore.getState();
      engine.start('relax', { day: 0, minutes: 600, timetable });
      bump();
    });
    const task = page.locator('.hud-task');
    await expect(task).toBeVisible();
    const a = (await task.boundingBox())!,
      b = (await friends.boundingBox())!;
    expect(b.y > a.y + a.height || b.x > a.x + a.width).toBe(true);
  });

  await test.step('the tasks in the Esc menu', async () => {
    await page.keyboard.press('Escape');
    await page.getByTestId('tile-tasks').click();
    const card = page.getByTestId('task-card');
    await expect(page.getByTestId('list-relax')).toBeFocused();
    await expect(page.getByTestId('list-relax')).toHaveAttribute(
      'data-state',
      'running',
    );
    await expect(page.getByTestId('task-card-step')).toContainText('Step 1');
    await page.getByTestId('task-stop').click();
    await expect(page.getByTestId('task-card-step')).toBeHidden();
    // The seminar is on Wednesdays: the clock goes there, and then it can start.
    await page.getByTestId('list-seminar').focus();
    if (await page.getByTestId('task-wait').isVisible()) {
      await page.getByTestId('task-wait').click();
      await expect(card).toContainText('is open');
    }
    await page.screenshot({ path: 'test-results/cards-tasks.png' });
    await page.getByTestId('page-start-seminar').click();
    await expect(page.locator('.hud-task')).toContainText('Seminar', {
      ignoreCase: true,
    });
    // And the way there: the guide leads as soon as the walking map is here.
    await expect(async () => {
      await page.keyboard.press('Escape');
      await page.getByTestId('tile-tasks').click();
      await page.getByTestId('task-way').click();
      await expect(card).toBeHidden({ timeout: 2000 });
    }).toPass({ timeout: 60_000 });
    await expect(page.getByTestId('guide')).toBeVisible();
  });
  expect(errors).toEqual([]);
});
