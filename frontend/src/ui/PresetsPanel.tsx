import { useMemo, useState } from 'react';
import { usePresets, type Preset } from '../state/presets';
import { useLayoutStore } from '../state/layoutStore';

// A few dominant swatches for a preset's card — dedupe the larger pieces' colours.
function palette(p: Preset): string[] {
  const order = ['sofa', 'bed', 'lrug', 'dtable', 'armchair', 'wardrobe', 'coffee'];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const slot of order) {
    const it = p.items.find((i) => i.id.endsWith(`-${slot}`));
    if (it && it.colorHex && !seen.has(it.colorHex.toLowerCase())) {
      seen.add(it.colorHex.toLowerCase());
      out.push(it.colorHex);
    }
    if (out.length >= 5) break;
  }
  return out;
}

export function PresetsPanel() {
  const presets = usePresets();
  const applyPreset = useLayoutStore((s) => s.applyPreset);
  const [open, setOpen] = useState(true);
  const [active, setActive] = useState<string | null>(null);
  const cards = useMemo(() => (presets ?? []).map((p) => ({ p, sw: palette(p) })), [presets]);

  if (!presets || presets.length === 0) return null;

  return (
    <div className={`presets-panel ${open ? 'open' : 'closed'}`}>
      <button className="presets-toggle" onClick={() => setOpen((o) => !o)}>
        <span>Design styles</span>
        <span className="presets-count">{presets.length}</span>
        <span className="presets-chevron">{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div className="presets-list">
          {cards.map(({ p, sw }) => (
            <button
              key={p.id}
              className={`preset-card ${active === p.id ? 'active' : ''}`}
              onClick={() => {
                applyPreset(p);
                setActive(p.id);
              }}
              title={p.description}
            >
              <span className="preset-swatches">
                {sw.map((c, i) => (
                  <span key={i} className="preset-swatch" style={{ background: c }} />
                ))}
              </span>
              <span className="preset-name">{p.name}</span>
              <span className="preset-desc">{p.description}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
