import { Scene } from './three/Scene';
import { TopBar } from './ui/TopBar';
import { LibraryPanel } from './ui/LibraryPanel';
import { RightPanel } from './ui/RightPanel';
import { useLayoutPersistence } from './api/layoutApi';

export function App() {
  const saveStatus = useLayoutPersistence();

  return (
    <div className="app">
      <TopBar saveStatus={saveStatus} />
      <LibraryPanel />
      <div className="viewport">
        <Scene />
        <div className="viewport-overlay bottom-left">
          <span className="hint">Drag to orbit · right-drag to pan/move · scroll to zoom · click a piece to edit</span>
        </div>
      </div>
      <RightPanel />
    </div>
  );
}
