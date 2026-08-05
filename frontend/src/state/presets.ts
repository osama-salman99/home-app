import { useEffect, useState } from 'react';
import type { PlacedItem, SunSettings } from '../lib/types';

// Curated style presets — full furnishings of the flat built from the real IKEA catalog, validated for
// fit and clearances. Served from the /media Caddy volume alongside products.json; bump
// PRESETS_VERSION on republish (the assets carry a 1-year immutable cache).
const PRESETS_VERSION = '20260805-agentplan';

export interface Preset {
  id: string;
  name: string;
  description: string;
  sun?: SunSettings;
  items: PlacedItem[];
}

let cache: Preset[] | null = null;
let inflight: Promise<Preset[]> | null = null;

export async function loadPresets(): Promise<Preset[]> {
  if (cache) return cache;
  if (!inflight) {
    inflight = fetch(`/media/presets.json?v=${PRESETS_VERSION}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((d: Preset[]) => {
        cache = Array.isArray(d) ? d : [];
        return cache;
      })
      .catch(() => {
        cache = [];
        return cache;
      });
  }
  return inflight;
}

export function usePresets(): Preset[] | null {
  const [presets, setPresets] = useState<Preset[] | null>(cache);
  useEffect(() => {
    let alive = true;
    loadPresets().then((p) => alive && setPresets(p));
    return () => {
      alive = false;
    };
  }, []);
  return presets;
}
