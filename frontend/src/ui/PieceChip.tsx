import { useLayoutStore } from '../state/layoutStore';
import type { PlacedItem } from '../lib/types';
import { useLinger } from './useLinger';

// 89.5 stays 89.5, 90.00000001 (a dragged-in float) reads 90.
const cmText = (v: number) => {
  const r = Math.round(v * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
};
/** Width × depth × height, the order IKEA prints it in. */
export const sizeText = (it: Pick<PlacedItem, 'w' | 'd' | 'h'>) => `${cmText(it.w)} × ${cmText(it.d)} × ${cmText(it.h)} cm`;

/**
 * The chip over the view for the piece you tapped: its name and its size. Selected (unlocked), it also
 * carries the quarter turn; tapped while locked it is read-only, so "how big is that?" never risks
 * moving anything. × lets go of it either way.
 *
 * `peekOnly`: the desktop shows it only for a locked tap, since a selected piece has the inspector.
 */
export function PieceChip({ peekOnly = false }: { peekOnly?: boolean }) {
  const items = useLayoutStore((s) => s.items);
  const selectedId = useLayoutStore((s) => s.selectedId);
  const peekId = useLayoutStore((s) => s.peekId);
  const select = useLayoutStore((s) => s.select);
  const updateItem = useLayoutStore((s) => s.updateItem);
  const selected = peekOnly ? null : items.find((it) => it.id === selectedId) ?? null;
  const held = selected ?? items.find((it) => it.id === peekId) ?? null;
  const { shown, leaving } = useLinger(held && { piece: held, isSelected: !!selected });
  if (!shown) return null;
  const { piece, isSelected } = shown;

  return (
    <div className={`m-selected ${isSelected ? '' : 'peek'} ${leaving ? 'leaving' : ''}`} role="group" aria-label={`${isSelected ? 'Selected' : 'Looking at'}: ${piece.name}`}>
      <span className="m-selected-text">
        <span className="m-selected-name">{piece.name}</span>
        <span className="m-selected-size" title="Width × depth × height">{sizeText(piece)}</span>
      </span>
      {isSelected && (
        // A quarter turn, the move a piece in a room this tight almost always wants; on a phone
        // there is no inspector to type an angle into. One tap is one undo step.
        <button
          className="m-selected-act"
          aria-label="Turn a quarter"
          title="Turn 90°"
          onClick={() => updateItem(piece.id, { rotationDeg: ((Math.round(piece.rotationDeg / 90) * 90 + 90) % 360 + 360) % 360 })}
        >
          <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="M15.5 10a5.5 5.5 0 1 1-1.6-3.9" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            <path d="M14.6 2.8v3.6H11" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      )}
      <button className="m-selected-act m-selected-x" aria-label={isSelected ? 'Deselect' : 'Close'} onClick={() => select(null)}>
        <span aria-hidden>×</span>
      </button>
    </div>
  );
}
