import { HOME_CONTROL } from '../lib/apartment';
import { useLayoutStore } from '../state/layoutStore';
import { useDesignsStore } from '../state/designsStore';
import { useSunClock, type LightMode } from '../state/sunClock';
import { useSensorStore, type SensorStatus } from '../state/sensorStore';

/** Which picture a phone tile draws (ui/LayersSheet.tsx). */
export type DisplayIcon =
  | 'person'
  | 'sight'
  | 'dims'
  | 'wallDims'
  | 'areas'
  | 'names'
  | 'wallLabels'
  | 'walls'
  | 'ceiling'
  | 'daylight'
  | 'now'
  | 'night'
  | 'snap'
  | 'pad';

export interface DisplayRow {
  key: string;
  label: string;
  /** Two words at most, for the phone's tiles. */
  short: string;
  icon: DisplayIcon;
  hint?: string;
  on: boolean;
  set: (v: boolean) => void;
}

/** One of a few settings that exclude each other (the light: now, day or night), drawn as a segmented control. */
export interface DisplayChoice {
  key: string;
  label: string;
  value: string;
  options: { value: string; label: string; icon: DisplayIcon; hint: string }[];
  set: (v: string) => void;
}

export interface DisplayGroup {
  group: string;
  rows: DisplayRow[];
  choice?: DisplayChoice;
}

/**
 * Every switch that changes what you see (and the one that changes how dragging behaves), in one list that the
 * desktop's Display menu and the phone's Layers sheet both draw. Every row is phrased so that ON = "this is in
 * the render", which is why Walls reads as Walls and not "Hide walls": the store keeps the inverted flag.
 */
export function useDisplayOptions(): { groups: DisplayGroup[]; editing: DisplayRow; sensorStatus: SensorStatus; sensorsOff: string | null; signedIn: boolean; ready: boolean } {
  const viewMode = useLayoutStore((s) => s.viewMode);
  const showDimensions = useLayoutStore((s) => s.showDimensions);
  const setShowDimensions = useLayoutStore((s) => s.setShowDimensions);
  const showWallDims = useLayoutStore((s) => s.showWallDims);
  const setShowWallDims = useLayoutStore((s) => s.setShowWallDims);
  const showAreas = useLayoutStore((s) => s.showAreas);
  const setShowAreas = useLayoutStore((s) => s.setShowAreas);
  const showLabels = useLayoutStore((s) => s.showLabels);
  const setShowLabels = useLayoutStore((s) => s.setShowLabels);
  const showWallLabels = useLayoutStore((s) => s.showWallLabels);
  const setShowWallLabels = useLayoutStore((s) => s.setShowWallLabels);
  const hideWalls = useLayoutStore((s) => s.hideWalls);
  const setHideWalls = useLayoutStore((s) => s.setHideWalls);
  const showCeiling = useLayoutStore((s) => s.showCeiling);
  const setShowCeiling = useLayoutStore((s) => s.setShowCeiling);
  const gridSnap = useLayoutStore((s) => s.gridSnap);
  const setGridSnap = useLayoutStore((s) => s.setGridSnap);
  const showWalkPad = useLayoutStore((s) => s.showWalkPad);
  const setShowWalkPad = useLayoutStore((s) => s.setShowWalkPad);

  // The live sensor is the household's own movement, so only a signed-in visitor is even offered it, and only
  // where the planner has a lights service to read it from.
  const signedIn = useDesignsStore((s) => s.authenticated);
  const ready = useDesignsStore((s) => s.ready);
  const showPerson = useSensorStore((s) => s.showPerson);
  const setShowPerson = useSensorStore((s) => s.setShowPerson);
  const showSight = useSensorStore((s) => s.showSight);
  const setShowSight = useSensorStore((s) => s.setShowSight);
  const sensorStatus = useSensorStore((s) => s.status);
  const sensorsOff = useSensorStore((s) => s.off);

  const lightMode = useSunClock((s) => s.lightMode);
  const setLightMode = useSunClock((s) => s.setLightMode);

  const groups: DisplayGroup[] = [
    {
      group: 'Measurements',
      rows: [
        { key: 'dims', label: 'Room dimensions', short: 'Dimensions', icon: 'dims', hint: 'Clear widths and depths, plan view', on: showDimensions, set: setShowDimensions },
        { key: 'wallDims', label: 'Wall thicknesses', short: 'Wall thickness', icon: 'wallDims', hint: 'Which run is a 250 party wall', on: showWallDims, set: setShowWallDims },
        { key: 'areas', label: 'Room areas', short: 'Room areas', icon: 'areas', hint: 'Washes each floor in its colour on the card', on: showAreas, set: setShowAreas },
      ],
    },
    {
      group: 'Labels',
      rows: [
        { key: 'names', label: 'Room names', short: 'Room names', icon: 'names', on: showLabels, set: setShowLabels },
        { key: 'wallLabels', label: 'Wall labels', short: 'Wall labels', icon: 'wallLabels', hint: 'What each wall carries', on: showWallLabels, set: setShowWallLabels },
      ],
    },
    {
      group: 'Light',
      rows: [],
      choice: {
        key: 'light',
        label: 'Light',
        value: lightMode,
        options: [
          { value: 'now', label: 'Now', icon: 'now', hint: 'Follows the sun outside' },
          { value: 'day', label: 'Day', icon: 'daylight', hint: 'Always 13:00 light' },
          { value: 'night', label: 'Night', icon: 'night', hint: 'Always after dark' },
        ],
        set: (v) => setLightMode(v as LightMode),
      },
    },
    {
      group: 'Structure',
      rows: [
        { key: 'walls', label: 'Walls', short: 'Walls', icon: 'walls', hint: 'Off to look straight down into the flat', on: !hideWalls, set: (v) => setHideWalls(!v) },
        { key: 'ceiling', label: 'Ceiling', short: 'Ceiling', icon: 'ceiling', on: showCeiling, set: setShowCeiling },
      ],
    },
  ];

  // First, not last: below the other groups these rows ended up past the bottom of a phone's menu, where they looked gone.
  if (signedIn && HOME_CONTROL) {
    groups.unshift({
      group: 'Live',
      rows: [
        { key: 'person', label: 'People', short: 'People', icon: 'person', hint: liveHint(sensorStatus, sensorsOff), on: showPerson, set: setShowPerson },
        {
          key: 'sight',
          label: 'Sensor sight',
          short: 'Sensor view',
          icon: 'sight',
          hint: sensorStatus === 'unreachable' ? liveHint(sensorStatus, null) : 'The flat as the sensors’ echoes see it, areas with someone in them lit',
          on: showSight,
          set: setShowSight,
        },
      ],
    });
  }

  // Not a visibility toggle: walking has its touch pad, every other view its snap.
  const walking = viewMode === 'walk' || viewMode === 'free';
  const editing: DisplayRow = walking
    ? { key: 'pad', label: 'On-screen arrows', short: 'Arrows', icon: 'pad', hint: 'Touch pad for walking without a keyboard', on: showWalkPad, set: setShowWalkPad }
    : { key: 'snap', label: 'Snap to grid', short: 'Snap to grid', icon: 'snap', hint: '5 cm steps, 15° turns', on: gridSnap, set: setGridSnap };

  return { groups, editing, sensorStatus, sensorsOff, signedIn, ready };
}

export function liveHint(status: SensorStatus, off: string | null): string {
  switch (status) {
    case 'connecting':
      return 'Connecting to the sensors…';
    case 'unreachable':
      return 'Can’t reach Home Control: sign in there first';
    default:
      return off ?? 'Where the sensors see someone';
  }
}
