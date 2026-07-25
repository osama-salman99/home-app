import { Scene } from './three/Scene';
import { TopBar } from './ui/TopBar';
import { LibraryPanel } from './ui/LibraryPanel';
import { RightPanel } from './ui/RightPanel';
import { WalkPad } from './ui/WalkPad';
import { useLayoutPersistence } from './api/layoutApi';

// Bump on every deploy — a visible build tag so we can confirm the browser isn't serving a stale
// cached tab before chasing a "still broken after deploy" report.
const BUILD = 'b34';

export function App() {
  const saveStatus = useLayoutPersistence();

  return (
    <div className="app">
      <TopBar saveStatus={saveStatus} />
      <LibraryPanel />
      <div className="viewport">
        <Scene />
        <span className="build-tag" title="build id">{BUILD}</span>
        <WalkPad />
      </div>
      <RightPanel />
    </div>
  );
}
