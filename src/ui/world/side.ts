/** Left, ahead, behind ... for somebody who cannot hear where a call comes from. */
export function side(angle: number): string {
  const a = Math.abs(angle);
  if (a < Math.PI / 7) return 'ahead';
  if (a > (Math.PI * 6) / 7) return 'behind you';
  const hand = angle > 0 ? 'right' : 'left';
  return a < (Math.PI * 5) / 14
    ? `ahead, ${hand}`
    : a > (Math.PI * 9) / 14
      ? `behind, ${hand}`
      : `on your ${hand}`;
}
