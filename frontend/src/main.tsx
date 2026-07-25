import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { useLayoutStore } from './state/layoutStore';
import './styles.css';

// Test hook: expose the layout store on window when the URL carries ?test so the headless
// verification harness can drive the full matrix (archetypes, dims, colors, positions). No-op
// in normal use.
if (typeof window !== 'undefined' && window.location.search.includes('test')) {
  (window as unknown as { __store: typeof useLayoutStore }).__store = useLayoutStore;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
