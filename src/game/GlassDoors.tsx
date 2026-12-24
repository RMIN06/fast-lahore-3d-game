import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { GlassDoorField } from '../realism/glass-doors';
import { halls } from '../realism/rooms-doors';
import { ROOM_STYLES } from '../realism/rooms-style';
import { sfx } from '../state/audio-store';
import { npcFeet } from '../state/npc-store';
import { usePlayerStore } from '../state/player-store';
import { entranceDoors, EntranceSwing } from '../systems/entrance-doors';
import { loadedCampus } from '../world/campus';
import { interiorLayouts } from '../world/interiors';

/** The glass main doors, which open when the player or a student comes near. */
export function GlassDoors() {
  const { swing, field } = useMemo(() => {
    const doors = entranceDoors(
      interiorLayouts(loadedCampus.campus),
      ROOM_STYLES.swingDoors.blocks,
    );
    return {
      swing: new EntranceSwing(doors),
      field: new GlassDoorField(doors),
    };
  }, []);
  useEffect(() => () => field.dispose(), [field]);
  const drawn = useRef(-1);

  useFrame((_, delta) => {
    const { position } = usePlayerStore.getState();
    // Only what the player opens is heard; students go in and out all day.
    for (let i = 0; i < swing.doors.length; i += 1)
      if (swing.startedBy(i, position)) sfx('door', swing.doors[i]!.position);
    const moving = swing.update(Math.min(delta, 0.1), position, npcFeet);
    if (!moving && drawn.current === halls.version) return;
    drawn.current = halls.version;
    field.update(swing.openness, halls.seen);
  });

  return <primitive object={field.mesh} />;
}
