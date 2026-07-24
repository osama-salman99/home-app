import { useEffect, useRef, useState } from 'react';
import { useLayoutStore } from '../state/layoutStore';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'disabled';

// Temporarily OFF while we're still iterating on the room/shell
// correctness — every load starts empty and nothing autosaves, so test/QA passes don't leave
// state behind. Flip back to true once the result looks right.
const PERSISTENCE_ENABLED = false;

export async function fetchLayout() {
  const res = await fetch('/api/layout');
  if (!res.ok) return null;
  return res.json();
}

async function putLayout(body: unknown) {
  await fetch('/api/layout', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

/** Loads the saved layout once, then autosaves on every change (debounced). */
export function useLayoutPersistence(): SaveStatus {
  const [status, setStatus] = useState<SaveStatus>('idle');
  const loadedRef = useRef(false);
  const timerRef = useRef<number | undefined>(undefined);

  const items = useLayoutStore((s) => s.items);
  const sun = useLayoutStore((s) => s.sun);
  const gridSnap = useLayoutStore((s) => s.gridSnap);
  const hydrate = useLayoutStore((s) => s.hydrate);
  const hydrated = useLayoutStore((s) => s.hydrated);

  useEffect(() => {
    if (!PERSISTENCE_ENABLED) {
      hydrate({ items: [] });
      loadedRef.current = true;
      return;
    }
    fetchLayout()
      .then((data) => {
        if (data && Array.isArray(data.items)) {
          hydrate(data);
        } else {
          hydrate({ items: [] });
        }
      })
      .catch(() => hydrate({ items: [] }))
      .finally(() => {
        loadedRef.current = true;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!PERSISTENCE_ENABLED) return;
    if (!hydrated || !loadedRef.current) return;
    setStatus('saving');
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      putLayout({ items, sun, gridSnap }).then(() => setStatus('saved'));
    }, 600);
    return () => window.clearTimeout(timerRef.current);
  }, [items, sun, gridSnap, hydrated]);

  return PERSISTENCE_ENABLED ? status : 'disabled';
}
