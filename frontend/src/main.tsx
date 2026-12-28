import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { useLayoutStore } from './state/layoutStore';
import { useDesignsStore } from './state/designsStore';
import { rememberView } from './state/viewPrefs';
import { useSensorStore } from './state/sensorStore';
import { useMeasureStore } from './state/measureStore';
import { startFirstFrame } from './lib/firstFrame';
import { startModelDownloads } from './lib/shownModels';
import './styles.css';

// Test hook: expose the stores on window when the URL carries ?test so the headless verification
// harness can drive the full matrix (archetypes, dims, colors, positions) and check what saving and
// design-switching actually did. No-op in normal use.
if (typeof window !== 'undefined' && window.location.search.includes('test')) {
  const w = window as unknown as {
    __store: typeof useLayoutStore;
    __designs: typeof useDesignsStore;
    __measure: typeof useMeasureStore;
    __sensors: typeof useSensorStore;
  };
  w.__store = useLayoutStore;
  w.__designs = useDesignsStore;
  w.__measure = useMeasureStore;
  w.__sensors = useSensorStore;
}

// Opens the way it was left on this device: Plan or 3D, and every layer switch.
rememberView();

// Work out whether we're signed in, then open the default design (Empty when we aren't). Started before the first
// render, so the design (and its models' downloads) arrive as soon as the start answer does.
void useDesignsStore.getState().init();
// The room's picture from last time goes up as soon as the design is known (and lets the opening go).
startFirstFrame();
// The furniture models (and their decoder) download from the moment the design is known.
startModelDownloads();

// iOS Safari only applies :active (the pressed look) once some touch listener exists.
document.addEventListener('touchstart', function () {}, { passive: true });

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
