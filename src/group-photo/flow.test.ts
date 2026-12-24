import { expect, test } from 'vitest';
import { COUNT, PhotoFlow } from './flow';
import type { FlowEvent } from './flow';

function run(flow: PhotoFlow, seconds: number, settled = true): FlowEvent[] {
  const all = flow.take();
  for (let t = 0; t < seconds; t += 1 / 30) {
    flow.step(1 / 30, settled);
    all.push(...flow.take());
  }
  return all;
}
const kinds = (all: FlowEvent[], kind: FlowEvent['kind']) =>
  all.filter((e) => e.kind === kind);

test('a whole photo: asked, gathered, counted, taken, shown, thanked', () => {
  const flow = new PhotoFlow();
  run(flow, 5);
  expect(flow.phase).toBe('waiting');
  expect(flow.accept()).toBe(true);
  expect(flow.accept()).toBe(false);
  run(flow, 3);
  expect(flow.phase).toBe('ready');
  expect(flow.pose).toBe('smile');
  flow.press();
  const all = run(flow, COUNT + 0.1);
  expect(kinds(all, 'tick').map((e) => 'left' in e && e.left)).toEqual([
    3, 2, 1,
  ]);
  expect(kinds(all, 'shot')).toHaveLength(1);
  expect(flow.phase).toBe('after');
  expect(flow.pose).toBe('smile');
  run(flow, 4);
  expect(flow.phase).toBe('ready');
  expect(flow.pose).toBe('victory');
  flow.finish();
  expect(flow.phase).toBe('look');
  run(flow, 60);
  expect(flow.phase).toBe('look');
  flow.choose('bye');
  run(flow, 5);
  expect(flow.phase).toBe('waiting');
});

test('nobody is photographed before everybody is there', () => {
  const flow = new PhotoFlow();
  flow.accept();
  run(flow, 5, false);
  expect(flow.phase).toBe('gather');
  flow.take();
  flow.press();
  flow.press();
  expect(flow.take()).toEqual([{ kind: 'say', line: 'wait' }]);
  // But somebody stuck does not stop the photo for good.
  run(flow, 10, false);
  expect(flow.phase).toBe('ready');
});

test('a picture that is being counted down is finished', () => {
  const flow = new PhotoFlow();
  flow.accept();
  run(flow, 3);
  flow.press();
  run(flow, 1);
  flow.press();
  flow.finish();
  expect(flow.phase).toBe('count');
  expect(flow.number).toBe(2);
  const all = run(flow, 2.1);
  expect(kinds(all, 'shot')).toHaveLength(1);
});

test('the picture just taken counts when the phone is put away at once', () => {
  const flow = new PhotoFlow();
  flow.accept();
  run(flow, 3);
  flow.press();
  run(flow, COUNT + 0.3);
  flow.finish();
  expect(flow.phase).toBe('look');
});

test('without a picture it is a friendly goodbye', () => {
  const flow = new PhotoFlow();
  flow.accept();
  flow.take();
  flow.finish();
  expect(flow.phase).toBe('bye');
  expect(flow.take()[0]).toEqual({ kind: 'say', line: 'none' });
});

test.each(['swap', 'selfie', 'camera'] as const)(
  'after the look %s goes on with the next pose',
  (way) => {
    const flow = new PhotoFlow();
    flow.accept();
    run(flow, 3);
    flow.press();
    run(flow, 6);
    flow.finish();
    flow.choose(way);
    expect(flow.way).toBe(way);
    expect(flow.phase).toBe('gather');
    run(flow, 3);
    flow.press();
    const all = run(flow, COUNT + 0.1);
    expect(kinds(all, 'shot')).toEqual([{ kind: 'shot', way }]);
  },
);

test('walking away ends it', () => {
  const flow = new PhotoFlow();
  flow.accept();
  flow.leave();
  expect(flow.phase).toBe('waiting');
});

test('the phone put away during the countdown ends it without a picture', () => {
  const flow = new PhotoFlow();
  flow.accept();
  run(flow, 3);
  flow.press();
  run(flow, 1);
  flow.finish(true);
  expect(flow.phase).toBe('bye');
  expect(kinds(run(flow, 5), 'shot')).toHaveLength(0);
});

test('a friend who has taken the picture shows it at once', () => {
  const flow = new PhotoFlow();
  flow.accept();
  run(flow, 3);
  flow.press();
  run(flow, 5);
  flow.finish();
  flow.choose('swap');
  run(flow, 3);
  flow.press();
  run(flow, 6);
  expect(flow.phase).toBe('look');
  expect(flow.pictures).toBe(2);
});

test('nobody blinks at the moment of the picture', () => {
  const flow = new PhotoFlow();
  flow.accept();
  run(flow, 3);
  flow.press();
  run(flow, COUNT - 1);
  expect(flow.eyesOpen).toBe(false);
  run(flow, 0.7);
  expect(flow.eyesOpen).toBe(true);
  expect(kinds(run(flow, 0.4), 'shot')).toHaveLength(1);
  expect(flow.eyesOpen).toBe(true);
  run(flow, 1);
  expect(flow.eyesOpen).toBe(false);
});
