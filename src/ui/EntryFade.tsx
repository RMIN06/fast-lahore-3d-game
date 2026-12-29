import { useRef } from 'react';
import { useWorldStore } from '../state/world-store';

/** Entry transition (M7): a short fade whenever you enter or leave a block. */
export function EntryFade() {
  const building = useWorldStore((s) => s.location.buildingId);
  // Not where play begins: that picture is there already, after the film or the loading.
  const began = useRef(building);
  const moved = useRef(false);
  moved.current ||= building !== began.current;
  if (!moved.current) return null;
  return (
    <div key={building ?? 'outdoors'} className="entry-fade" aria-hidden />
  );
}
