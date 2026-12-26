import { afterEach, expect, test, vi } from 'vitest';
import { QUIET_MS, resetInvites, useInviteStore } from './invite-store';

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

test('an offer for once does not come back when it was let pass, but does when it was taken', () => {
  const { offer, dismiss, accept } = useInviteStore.getState();
  const rain = { ...card('rain'), once: true };
  expect(offer(rain, 0)).toBe(true);
  accept();
  expect(rain.accept).toHaveBeenCalledOnce();
  expect(offer(rain, QUIET_MS + 1)).toBe(true);
  dismiss();
  expect(offer(rain, 20 * QUIET_MS)).toBe(false);
  // Any other offer only keeps quiet for a while.
  expect(offer(card('fog'), 0)).toBe(true);
  dismiss();
  expect(offer(card('fog'), QUIET_MS + 1)).toBe(true);
});

test('after a rest offers come again by themselves', () => {
  const { offer, rest } = useInviteStore.getState();
  rest(20_000, 1000);
  rest(5_000, 1000); // a shorter one does not end the longer one
  expect(offer(card('rain'), 20_999)).toBe(false);
  expect(offer(card('rain'), 21_000)).toBe(true);
});
