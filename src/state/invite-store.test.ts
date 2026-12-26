import { afterEach, expect, test, vi } from 'vitest';
import { resetInvites, useInviteStore } from './invite-store';

vi.mock('../systems/prayer-times', () => ({ atJummah: () => false }));
afterEach(() => {
  resetInvites();
  useInviteStore.setState({ hushed: false });
});

const card = (id: string) => ({ id, title: id, text: id, accept: vi.fn() });

test('while something is going on nobody is called away from it', () => {
  const { offer, hush } = useInviteStore.getState();
  expect(offer(card('rain'))).toBe(true);
  hush(true); // the offer that is up goes, and no other one comes
  expect(useInviteStore.getState().invite).toBeUndefined();
  expect(offer(card('night'))).toBe(false);
  hush(false);
  // It was never seen, so it may come at once.
  expect(offer(card('night'))).toBe(true);
});
