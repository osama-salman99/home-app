import { Scene } from './three/Scene';
import { TopBar } from './ui/TopBar';
import { LibraryPanel } from './ui/LibraryPanel';
import { RightPanel } from './ui/RightPanel';
import { WalkPad } from './ui/WalkPad';
import { useLayoutPersistence } from './api/layoutApi';
import { useLayoutStore } from './state/layoutStore';

export function App() {
  const saveStatus = useLayoutPersistence();
  const viewMode = useLayoutStore((s) => s.viewMode);
  const hint =
    viewMode === 'walk'
      ? 'W A S D / arrows to walk · Shift to run · drag to look around'
      : viewMode === 'free'
        ? 'W A S D to fly · E/Q (or Space/C) up/down · Shift faster · drag to look'
        : 'Drag to orbit · right-drag to pan/move · scroll to zoom · click a piece to edit';

  return (
    <div className="app">
      <TopBar saveStatus={saveStatus} />
      <LibraryPanel />
      <div className="viewport">
        <Scene />
        <div className="viewport-overlay bottom-left">
          <span className="hint">{hint}</span>
        </div>
        <WalkPad />
      </div>
      <RightPanel />
    </div>
  );
}
