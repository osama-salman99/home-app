import { PhoneSheet } from './PhoneSheet';
import { useDesignsStore } from '../state/designsStore';
import { EMPTY_ID } from '../api/designsApi';

const edited = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });

/**
 * The phone's design list, opened from the title: every saved layout as a full-width row with when it last
 * changed, the open one ticked. Picking one opens it and puts the sheet away. Read-only by design: creating
 * and renaming live on the desktop, where the editing does.
 */
export function DesignsSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const designs = useDesignsStore((s) => s.designs);
  const currentId = useDesignsStore((s) => s.currentId);
  const openDesign = useDesignsStore((s) => s.open);

  return (
    <PhoneSheet open={open} onClose={onClose} title="Designs" className="d-sheet">
      <ul className="d-list">
        {designs.map((d) => {
          const on = d.id === currentId;
          const when = d.updatedAt ? edited.format(new Date(d.updatedAt)) : null;
          return (
            <li key={d.id}>
              <button
                className={`d-row ${on ? 'on' : ''}`}
                aria-current={on ? 'true' : undefined}
                onClick={() => {
                  if (!on) void openDesign(d.id);
                  onClose();
                }}
              >
                <span className="d-row-text">
                  <span className="d-row-name">{d.name}</span>
                  <span className="d-row-sub">{d.id === EMPTY_ID ? 'The bare flat' : when ? `Changed ${when}` : 'Saved design'}</span>
                </span>
                {on && (
                  <svg className="d-row-tick" viewBox="0 0 20 20" aria-hidden="true">
                    <path d="M4.5 10.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </PhoneSheet>
  );
}
