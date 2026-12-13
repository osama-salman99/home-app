import { useMemo } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import {
  WALLS,
  wallBox,
  EXTERIOR_WALL,
  WALL_THICKNESS,
  CEILING_HEIGHT,
  WIDTH,
  DEPTH,
  GLAZED_WINDOWS,
  GLAZED_DOOR_HEIGHT,
  WINDOW_SILL,
  ROOM_LABELS,
  WALL_LABELS,
  SOLID_VOIDS,
  DOORS,
  DOOR_OPENINGS,
  WINDOW_OPENINGS,
  TILE_FLOORS,
  type GlazedWindow,
  type DoorLeaf,
} from '../lib/dimensions';
import { OAK_TILE_M, sharedTextures } from '../lib/textures';
import { FixedFixtures } from './FixedFixtures';
import { Later } from './buildTurns';
import { SIGHT_SKIN } from './SensorSight';
import { useLayoutStore } from '../state/layoutStore';

// World-space helper: the plan's (x, z) in meters map directly to Three's (x, z); y is up.
function wallMesh(seg: (typeof WALLS)[number], key: number, texture: THREE.Texture) {
  const b = wallBox(seg);
  if (Math.max(b.x2 - b.x1, b.z2 - b.z1) < 0.01) return null;
  const midX = (b.x1 + b.x2) / 2;
  const midZ = (b.z1 + b.z2) / 2;
  const w = b.x2 - b.x1;
  const d = b.z2 - b.z1;
  return (
    <mesh key={key} position={[midX, CEILING_HEIGHT / 2, midZ]} castShadow receiveShadow>
      <boxGeometry args={[w, CEILING_HEIGHT, d]} />
      <meshStandardMaterial map={texture} roughness={0.8} />
    </mesh>
  );
}

/** How far the frame's room face sits back from the wall's room face: the reveal a sofa can tuck into. */
const WINDOW_REVEAL = 0.13;

/** A punched window (glass pane + dark frame) in either a wall along X (axis 'x') or one along Z
 * (axis 'z'). Sits from the sill up to GLAZED_DOOR_HEIGHT; the wall header above is drawn as a
 * lintel. A window that reaches the floor is a French window with a Juliet railing outside. As in the photos:
 * a dark bronze frame set 13 cm back from the room face of the wall, one pane wide, a transom at 1.25 m, the
 * light above it an opening sash with its lever handle on the bottom rail. */
function GlazedWindowMesh({ win }: { win: GlazedWindow }) {
  const frameColor = '#2f2a25';
  const transomY = 1.25;
  const w = win.to - win.from;
  const sill = win.sill ?? WINDOW_SILL;
  const head = GLAZED_DOOR_HEIGHT;
  // A raised sill gets a projecting board you can stand things on; a near-floor one is a French
  // window, which outside has a Juliet railing instead.
  const hasSillBoard = sill > 0.25;
  const h = head - sill;
  const midRun = (win.from + win.to) / 2;
  const midY = (sill + head) / 2;
  // Local +z is the room side in both orientations. The frame is 80 deep, its room face WINDOW_REVEAL behind
  // the wall's room face.
  const fd = 0.08;
  const fz = EXTERIOR_WALL / 2 - WINDOW_REVEAL - fd / 2;
  const hasTransom = transomY > sill + 0.3 && transomY < head - 0.3;
  // Position + orientation depend on which wall the window is in.
  const pos: [number, number, number] = win.axis === 'x' ? [midRun, 0, win.at] : [win.at, 0, midRun];
  const rotY = win.axis === 'x' ? 0 : Math.PI / 2; // side-wall windows face along ±X
  const frame = <meshStandardMaterial color={frameColor} roughness={0.45} metalness={0.25} />;
  const fw = 0.07; // outer frame face width
  const sw = 0.06; // sash face width
  return (
    <group position={pos} rotation={[0, rotY, 0]}>
      {/* glass pane — plain transparent material, not `transmission` (relies on a back-buffer
          sample that software-rendered / older-GPU contexts can render as solid black) */}
      <mesh position={[0, midY, fz]}>
        <planeGeometry args={[w - fw, h - fw]} />
        <meshPhysicalMaterial color="#dceaf5" roughness={0.08} metalness={0} transparent opacity={0.22} depthWrite={false} />
      </mesh>
      {/* outer frame: head, bottom, jambs */}
      <mesh position={[0, head - fw / 2, fz]}>
        <boxGeometry args={[w, fw, fd]} />
        {frame}
      </mesh>
      <mesh position={[0, sill + fw / 2, fz]}>
        <boxGeometry args={[w, fw, fd]} />
        {frame}
      </mesh>
      {[-w / 2 + fw / 2, w / 2 - fw / 2].map((x, i) => (
        <mesh key={i} position={[x, midY, fz]}>
          <boxGeometry args={[fw, h - 2 * fw, fd]} />
          {frame}
        </mesh>
      ))}
      {hasTransom && (
        <>
          <mesh position={[0, transomY, fz]}>
            <boxGeometry args={[w - 2 * fw, 0.08, fd]} />
            {frame}
          </mesh>
          {/* the opening sash in the upper light: its own frame standing a little proud of the outer one */}
          {(() => {
            const y0 = transomY + 0.04;
            const y1 = head - fw;
            const x0 = -w / 2 + fw;
            const x1 = w / 2 - fw;
            const sz = fz + fd / 2 + 0.01; // proud of the outer frame, as an opening sash is
            return (
              <>
                <mesh position={[0, y0 + sw / 2, sz]}>
                  <boxGeometry args={[x1 - x0, sw, 0.04]} />
                  {frame}
                </mesh>
                <mesh position={[0, y1 - sw / 2, sz]}>
                  <boxGeometry args={[x1 - x0, sw, 0.04]} />
                  {frame}
                </mesh>
                {[x0 + sw / 2, x1 - sw / 2].map((x, i) => (
                  <mesh key={i} position={[x, (y0 + y1) / 2, sz]}>
                    <boxGeometry args={[sw, y1 - y0 - 2 * sw, 0.04]} />
                    {frame}
                  </mesh>
                ))}
                {/* lever handle on the sash's bottom rail: a rose and a horizontal grip */}
                <mesh position={[0.07, y0 + sw / 2, sz + 0.035]}>
                  <boxGeometry args={[0.035, 0.07, 0.03]} />
                  <meshStandardMaterial color="#9a9c9e" roughness={0.35} metalness={0.7} />
                </mesh>
                <mesh position={[0.01, y0 + sw / 2, sz + 0.06]}>
                  <boxGeometry args={[0.14, 0.022, 0.022]} />
                  <meshStandardMaterial color="#9a9c9e" roughness={0.35} metalness={0.7} />
                </mesh>
              </>
            );
          })()}
        </>
      )}
      {/* spandrel below the sill */}
      <mesh position={[0, sill / 2, -WINDOW_REVEAL / 2]}>
        <boxGeometry args={[w, sill, EXTERIOR_WALL - WINDOW_REVEAL]} />
        <meshStandardMaterial color="#e9e6df" roughness={0.85} />
      </mesh>
      {hasSillBoard && (
        <mesh position={[0, sill, EXTERIOR_WALL / 2 - WINDOW_REVEAL / 2 + 0.04]} castShadow receiveShadow>
          <boxGeometry args={[w + 0.06, 0.04, WINDOW_REVEAL + 0.08]} />
          <meshStandardMaterial color="#f4f2ec" roughness={0.6} />
        </mesh>
      )}
      {!hasSillBoard && (
        <group position={[0, 0, -EXTERIOR_WALL / 2 - 0.02]}>
          {[1.02, 0.68, 0.34].map((y, i) => (
            <mesh key={i} position={[0, y, 0]}>
              <boxGeometry args={[w - 0.02, 0.03, 0.03]} />
              <meshStandardMaterial color="#4a4d52" roughness={0.5} metalness={0.4} />
            </mesh>
          ))}
          {[-w / 2 + 0.03, w / 2 - 0.03].map((x, i) => (
            <mesh key={`p${i}`} position={[x, 0.53, 0]}>
              <boxGeometry args={[0.04, 1.06, 0.04]} />
              <meshStandardMaterial color="#4a4d52" roughness={0.5} metalness={0.4} />
            </mesh>
          ))}
        </group>
      )}
    </group>
  );
}

/** A hinged door leaf, slightly ajar: a plain white flush door with a chrome handle. */
function DoorLeafMesh({ door }: { door: DoorLeaf }) {
  const { hx, hz, w, rot, sliding } = door;
  const h = sliding ? 2.1 : 2.05;
  // A sliding door sits on a track roughly centred on the divider; it lives in its own opening
  // (no wall behind), so it needs only a hair of offset — a big offset made it read as a slab
  // stuck proud of the wall.
  const depthOffset = sliding ? 0.02 : 0;
  return (
    <group position={[hx + depthOffset, 0, hz]} rotation={[0, rot, 0]}>
      <mesh position={[w / 2, h / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[w, h, 0.04]} />
        <meshStandardMaterial color="#f0ede6" roughness={0.55} />
      </mesh>
      {/* handle: a flush pull for the slider, a lever for a hinged leaf */}
      {sliding ? (
        <mesh position={[w - 0.12, 1.05, 0.03]}>
          <boxGeometry args={[0.02, 0.28, 0.02]} />
          <meshStandardMaterial color="#b9bcc0" metalness={0.7} roughness={0.3} />
        </mesh>
      ) : (
        <mesh position={[w - 0.09, 1.05, 0.05]} castShadow>
          <boxGeometry args={[0.12, 0.03, 0.03]} />
          <meshStandardMaterial color="#b9bcc0" metalness={0.7} roughness={0.3} />
        </mesh>
      )}
    </group>
  );
}

export function ApartmentShell() {
  const tex = sharedTextures();
  const viewMode = useLayoutStore((s) => s.viewMode);
  const hideWalls = useLayoutStore((s) => s.hideWalls);
  const showCeiling = useLayoutStore((s) => s.showCeiling);
  const showWallLabels = useLayoutStore((s) => s.showWallLabels);
  const showLabels = useLayoutStore((s) => s.showLabels);
  const showDimensions = useLayoutStore((s) => s.showDimensions);

  // One sheet of the plank texture covers a known patch of real floor, so the repeat is derived from
  // the room rather than eyeballed — get this wrong and the boards come out the wrong width.
  const oakFloor = useMemo(() => {
    const scale = (src: THREE.Texture) => {
      const t = src.clone();
      t.repeat.set(WIDTH / OAK_TILE_M.w, DEPTH / OAK_TILE_M.d);
      t.needsUpdate = true;
      return t;
    };
    return { color: scale(tex.oak), bump: scale(tex.oakBump) };
  }, [tex.oak, tex.oakBump]);

  const wallTex = useMemo(() => {
    const t = tex.wall.clone();
    t.needsUpdate = true;
    return t;
  }, [tex.wall]);

  return (
    <group>
      {/* oak floor under the whole flat; the tiled rooms lie on top of it */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[WIDTH / 2, 0, DEPTH / 2]} receiveShadow>
        <planeGeometry args={[WIDTH, DEPTH]} />
        {/* Satin-matte with a shallow emboss: a soft sheen near the window but no mirror
            reflection, and a surface texture that is felt rather than seen. */}
        <meshStandardMaterial
          map={oakFloor.color}
          bumpMap={oakFloor.bump}
          bumpScale={0.35}
          roughness={0.62}
          metalness={0}
        />
      </mesh>

      {/* Tiled floor, as the apartment file lays it. */}
      {TILE_FLOORS.map((r, i) => (
        <mesh
          key={`tile-${i}`}
          rotation={[-Math.PI / 2, 0, 0]}
          position={[(r.x1 + r.x2) / 2, 0.002, (r.z1 + r.z2) / 2]}
          receiveShadow
        >
          <planeGeometry args={[r.x2 - r.x1, r.z2 - r.z1]} />
          <meshStandardMaterial map={tex.tile} roughness={0.35} />
        </mesh>
      ))}

      {/* Ceiling — on by default. Its single face points down into the room, so it is only ever
          drawn from inside: the overhead 3D/plan cameras look at a culled backface and see straight
          through to the floor, while a walk-through gets a real ceiling overhead. It casts no
          shadow, so having it on doesn't darken the flat either. */}
      {showCeiling && (
        <mesh
          rotation={[Math.PI / 2, 0, 0]}
          position={[WIDTH / 2, CEILING_HEIGHT, DEPTH / 2]}
          receiveShadow
        >
          <planeGeometry args={[WIDTH, DEPTH]} />
          <meshStandardMaterial color="#f2efe9" roughness={0.95} />
        </mesh>
      )}

      {/* Walls, lintels, and door leaves — hidden when "Hide walls" is on for an unobstructed
          doll-house view of the floor and furniture. The glazed doors (windows) stay so the
          window line and outdoor view remain readable. */}
      {!hideWalls && WALLS.map((seg, i) => wallMesh(seg, i, wallTex))}

      {/* The voids (ducts, shafts), filled solid to the ceiling. They can be neither entered nor
          used, and drawn as floor they look like small rooms left unfitted. Grouped with the walls
          so "Hide walls" opens them up along with everything else. */}
      {!hideWalls &&
        SOLID_VOIDS.map((v) => (
          <mesh
            key={`void-${v.name}`}
            position={[(v.x1 + v.x2) / 2, CEILING_HEIGHT / 2, (v.z1 + v.z2) / 2]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[v.x2 - v.x1, CEILING_HEIGHT, v.z2 - v.z1]} />
            <meshStandardMaterial map={wallTex} roughness={0.8} />
          </mesh>
        ))}

      {/* Wall headers (lintels) above every door and window — the wall continues from the top
          of the opening up to the ceiling. */}
      {!hideWalls &&
        [...DOOR_OPENINGS, ...WINDOW_OPENINGS].map((o, i) => {
          const len = o.to - o.from;
          const mid = (o.from + o.to) / 2;
          const hh = CEILING_HEIGHT - o.headY;
          const yy = o.headY + hh / 2;
          const pos: [number, number, number] = o.axis === 'z' ? [o.at, yy, mid] : [mid, yy, o.at];
          const ot = o.t ?? WALL_THICKNESS;
          const size: [number, number, number] =
            o.axis === 'z' ? [ot, hh, len + ot] : [len + ot, hh, ot];
          return (
            <mesh key={`lintel-${i}`} position={pos} castShadow receiveShadow>
              <boxGeometry args={size} />
              <meshStandardMaterial map={wallTex} roughness={0.8} />
            </mesh>
          );
        })}

      {GLAZED_WINDOWS.map((w, i) => (
        <GlazedWindowMesh key={i} win={w} />
      ))}

      {!hideWalls &&
        DOORS.map((d, i) => (
          <DoorLeafMesh key={i} door={d} />
        ))}

      {/* The sight view redraws what is in here as lines; the walls around it stay as they are. */}
      <group name={SIGHT_SKIN}>
        <Later>
          <FixedFixtures />
        </Later>
      </group>

      {/* Room names are off unless asked for: the rooms read from their own shape, and the labels
          sit on top of the furniture. Still suppressed while Dimensions is on, where the figures
          need the room. */}
      {showLabels && !showDimensions && (viewMode === 'orbit' || viewMode === 'plan') && ROOM_LABELS.map((r) => (
        <Html key={r.name} position={[r.x, 0.02, r.z]} center transform={false} occlude={false}>
          <div
            style={{
              fontFamily: 'Space Grotesk, sans-serif',
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: 'rgba(232,234,237,0.55)',
              pointerEvents: 'none',
              whiteSpace: 'nowrap',
              transform: 'translate(-50%, -50%)',
            }}
          >
            {r.name}
          </div>
        </Html>
      ))}

      {showWallLabels && (viewMode === 'orbit' || viewMode === 'plan') && WALL_LABELS.map((w) => (
        <Html key={w.zone + w.wall} position={[w.x, 0.02, w.z]} center transform={false} occlude={false}>
          <div
            style={{
              fontFamily: 'Space Grotesk, sans-serif',
              fontSize: 10,
              fontWeight: 700,
              letterSpacing: '0.1em',
              textTransform: 'uppercase',
              color: 'rgba(214,138,76,0.85)',
              pointerEvents: 'none',
              whiteSpace: 'nowrap',
              transform: 'translate(-50%, -50%)',
              textAlign: 'center',
              lineHeight: 1.35,
            }}
          >
            {w.zone} {w.wall}
            <div style={{ fontWeight: 500, opacity: 0.75 }}>{w.carries}</div>
          </div>
        </Html>
      ))}
    </group>
  );
}
