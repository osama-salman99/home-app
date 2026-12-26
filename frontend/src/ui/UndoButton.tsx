import { useLayoutStore } from '../state/layoutStore';
import { useLinger } from './useLinger';

/**
 * The phone's Undo: a round button stacked on top of the lock that takes back the last change to the
 * furniture — a drag, a rotate, a removal. The desktop has ⌘Z; a phone has no keyboard, and a stray
 * drag in Plan is exactly the mistake that needs undoing.
 *
 * Only there while there is something to undo, so the look-only view stays clean until the moment it
 * is needed. Undoing changes the items, so the autosave writes the undone layout back like any edit.
 */
export function UndoButton() {
  const canUndo = useLayoutStore((s) => s.past.length > 0);
  const undo = useLayoutStore((s) => s.undo);
  const { shown, leaving } = useLinger(canUndo || null);
  if (!shown) return null;

  return (
    <button className={`m-undo ${leaving ? 'leaving' : ''}`} onClick={undo} aria-label="Undo the last change" title="Undo">
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path
          d="M7.5 5 4 8.5 7.5 12M4.5 8.5h7a4.5 4.5 0 0 1 0 9H9"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
}
