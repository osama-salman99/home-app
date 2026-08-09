import { useEffect } from 'react';
import { Scene } from './three/Scene';
import { TopBar } from './ui/TopBar';
import { LibraryPanel } from './ui/LibraryPanel';
import { RightPanel } from './ui/RightPanel';
import { WalkPad } from './ui/WalkPad';
import { CanvasErrorBoundary } from './ui/CanvasErrorBoundary';
import { MobileApp } from './ui/MobileApp';
import { DesignsPanel } from './ui/DesignsPanel';
import { useIsPhone } from './ui/useIsPhone';
import { useDesignsStore } from './state/designsStore';
import { useLayoutStore } from './state/layoutStore';

export function App() {
  const isPhone = useIsPhone();

  // Work out whether we're signed in, then open the default design (Empty when we aren't).
  useEffect(() => {
    useDesignsStore.getState().init();
  }, []);

  // Global shortcuts: ⌘Z / Ctrl+Z to undo (redo with ⇧ or Ctrl+Y), Backspace or Delete to remove the
  // selected piece. All ignored while typing in a field, so Backspace still deletes characters in the
  // numeric dimension inputs and the browser's own text-undo keeps working there.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.key === 'Backspace' || e.key === 'Delete') {
        const { selectedId, removeItem } = useLayoutStore.getState();
        if (!selectedId) return;
        // Backspace is still "go back" in some browsers, and the piece is already gone by then.
        e.preventDefault();
        removeItem(selectedId); // takes its own undo snapshot, so ⌘Z brings the piece back
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) return;
      const k = e.key.toLowerCase();
      if (k === 'z') {
        e.preventDefault();
        if (e.shiftKey) useLayoutStore.getState().redo();
        else useLayoutStore.getState().undo();
      } else if (k === 'y') {
        e.preventDefault();
        useLayoutStore.getState().redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Phone: a stripped-down Plan-only viewer. Desktop is unchanged.
  if (isPhone) return <MobileApp />;

  return (
    <div className="app">
      <TopBar />
      <LibraryPanel />
      <div className="viewport">
        <CanvasErrorBoundary>
          <Scene />
        </CanvasErrorBoundary>
        <WalkPad />
      </div>
      <div className="rightcol">
        <RightPanel />
        <DesignsPanel />
      </div>
    </div>
  );
}
