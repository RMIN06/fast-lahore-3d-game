import { lazy, Suspense, useEffect } from 'react';
import { useAppStore } from '../state/app-store';
import { SettingsPanel } from './SettingsPanel';
import { DialogueBox } from './DialogueBox';
import { PlaceChoice } from './cards/PlaceChoice';
import { ControlsPanel } from './menus/ControlsPanel';
import { MapPage } from './menus/MapPage';
import { PauseMenu } from './menus/PauseMenu';
import { goBack } from './menus/store';
import { warmTiles } from './menus/tile-cards';
import { Phone } from './phone/Phone';

const MysteryPanel = lazy(() => import('../mystery/MysteryPanel'));

export function Overlays() {
  const overlay = useAppStore((s) => s.overlay);
  useEffect(() => {
    const later = setTimeout(warmTiles, 8000);
    return () => clearTimeout(later);
  }, []);
  if (overlay === 'pause') return <PauseMenu />;
  if (overlay === 'settings') return <SettingsPanel onClose={goBack} />;
  if (overlay === 'phone') return <Phone />;
  if (overlay === 'map') return <MapPage />;
  if (overlay === 'play') return <PlaceChoice />;
  if (overlay === 'dialogue') return <DialogueBox />;
  if (overlay === 'controls') return <ControlsPanel onClose={goBack} />;
  if (overlay === 'mystery')
    return (
      <Suspense fallback={null}>
        <MysteryPanel />
      </Suspense>
    );
  return null;
}
