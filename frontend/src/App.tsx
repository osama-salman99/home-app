import { Scene } from './three/Scene';
import { TopBar } from './ui/TopBar';
import { LibraryPanel } from './ui/LibraryPanel';
import { RightPanel } from './ui/RightPanel';
import { WalkPad } from './ui/WalkPad';
import { PresetsPanel } from './ui/PresetsPanel';
import { CanvasErrorBoundary } from './ui/CanvasErrorBoundary';
import { useLayoutPersistence } from './api/layoutApi';

export function App() {
  const saveStatus = useLayoutPersistence();

  return (
    <div className="app">
      <TopBar saveStatus={saveStatus} />
      <LibraryPanel />
      <div className="viewport">
        <CanvasErrorBoundary>
          <Scene />
        </CanvasErrorBoundary>
        <PresetsPanel />
        <WalkPad />
      </div>
      <RightPanel />
    </div>
  );
}
