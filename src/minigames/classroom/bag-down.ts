import { loadClips, loadPerson } from '../../realism/people';
import type { PersonAsset } from '../../realism/people';
import type { CharacterRig } from '../../world/character-mesh';
import { leaveKit, takeKit } from '../sports/players';
import type { Kit } from '../sports/players';

// Some students have a backpack on. Whoever sits down in class takes it off,
// or it would stick through the back of the chair; it stands beside the desk
// then (clutter.ts).

/** Takes the bag off this rig when its body has come. Returns what ends it. */
export function bagDown(rig: CharacterRig): () => void {
  let gone = false,
    worn: { asset: PersonAsset; kit: Kit } | undefined;
  void Promise.all([loadClips(), loadPerson(rig.person)])
    .then(async ([{ skeleton }, asset]) => {
      // The rig waits for the same files and may be served a little later.
      for (let i = 0; i < 40 && !rig.ready && !gone; i += 1)
        await new Promise((r) => setTimeout(r, 50));
      if (gone || !rig.ready) return;
      const kit = takeKit(asset, skeleton.names);
      if (!kit.bag) return leaveKit(asset, kit);
      worn = { asset, kit };
      rig.wear(kit, kit.clean);
    })
    // Without the file nobody is drawn at all; the rig says so itself.
    .catch(() => undefined);
  return () => {
    gone = true;
    if (worn) leaveKit(worn.asset, worn.kit);
    worn = undefined;
  };
}
