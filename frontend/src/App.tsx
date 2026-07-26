import { useEffect } from 'react';
import { Scene } from './three/Scene';
import { TopBar } from './ui/TopBar';
import { LibraryPanel } from './ui/LibraryPanel';
import { RightPanel } from './ui/RightPanel';
import { WalkPad } from './ui/WalkPad';
import { PresetsPanel } from './ui/PresetsPanel';
import { CanvasErrorBoundary } from './ui/CanvasErrorBoundary';
import { MobileApp } from './ui/MobileApp';
import { useIsPhone } from './ui/useIsPhone';
import { useLayoutPersistence } from './api/layoutApi';
import { useLayoutStore } from './state/layoutStore';

export function App() {
  const saveStatus = useLayoutPersistence();
  const isPhone = useIsPhone();

  // Global undo/redo: ⌘Z / Ctrl+Z (redo with ⇧ or Ctrl+Y). Ignored while typing in a field so the
  // browser's native text-undo still works there.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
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

  // Phone: a stripped-down Plan-only viewer with a design-style picker. Desktop is unchanged.
  if (isPhone) return <MobileApp />;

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
