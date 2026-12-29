/**
 * A key to press, with a ring round it. `held` (0..1) fills the ring while the key
 * has to be held; without it there is only the key.
 */
export function KeyRing({ label, held }: { label: string; held?: number }) {
  return (
    <span className="key-ring" data-held={held !== undefined || undefined}>
      {held !== undefined && (
        <svg viewBox="0 0 40 40" aria-hidden>
          <circle cx="20" cy="20" r="18" pathLength="1" />
          <circle
            cx="20"
            cy="20"
            r="18"
            pathLength="1"
            strokeDasharray="1 1"
            strokeDashoffset={1 - Math.max(0, Math.min(1, held))}
          />
        </svg>
      )}
      <kbd>{label}</kbd>
    </span>
  );
}
