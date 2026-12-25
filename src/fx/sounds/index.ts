import type { Recipes } from '../recipe';

// Every file in this folder is one topic: `export default { ... } satisfies Recipes`.
// A sound `beat` in heart.ts is called `fx-heart-beat` and belongs to the group
// `fx-heart`, which is computed when a game asks for it (`fxWant('heart')`).

const files = import.meta.glob<{ default: Recipes }>(
  ['./*.ts', '!./index.ts', '!./*.test.ts'],
  { eager: true },
);

export const TOPICS: readonly { topic: string; recipes: Recipes }[] =
  Object.entries(files).map(([path, file]) => ({
    topic: /([\w-]+)\.ts$/.exec(path)![1]!,
    recipes: file.default,
  }));
