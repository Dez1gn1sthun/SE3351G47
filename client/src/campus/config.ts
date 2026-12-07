/**
 * Shared, site-wide settings. Everything that a designer or teammate might want
 * to tweak after a model update lives here.
 */

const base = import.meta.env.BASE_URL;

export const MODELS = {
  /** Western Engineering campus scan (satellite-style photogrammetry + empties). */
  campus: `${base}models/eng-campus.glb`,
} as const;

/** A room a campus marker can open. */
export interface RoomDefinition {
  /** Scan file to load when the marker is clicked. */
  model: string;
  title: string;
  kicker: string;
  credit: string;
}

/**
 * Rooms the campus can open. The key is also the room id in `content.json`, so
 * the tour's information points, viewpoints and plan come from the same name.
 */
export const ROOMS: Readonly<Record<string, RoomDefinition>> = {
  'aceb-1420': {
    model: `${base}models/aceb-1420.glb`,
    title: 'ACEB 1420',
    kicker: 'LiDAR scan',
    credit: 'Scaniverse',
  },
};

/** One clickable marker on the campus model. */
export interface CampusMarkerDefinition {
  /** Name of the empty in `eng-campus.glb` the marker hangs from. */
  node: string;
  /**
   * Where the marker goes if the empty is missing from the export; without it a
   * re-export that drops the empty would take the marker with it.
   */
  fallback: readonly [number, number, number];
  /** Small uppercase line above the title. */
  kicker: string;
  /** Card headline. */
  title: string;
  /** Second line: the invitation, or why there is no room to open. */
  hint: string;
  /**
   * Key into `ROOMS` to open on click; `null` while the building has no scan,
   * in which case a click opens the building in the Buildings & rooms panel.
   */
  room: string | null;
}

/**
 * The buildings that carry a marker. To add a scanned room: drop the `.glb` in,
 * add it to `ROOMS`, and point the building's `room` at it here.
 */
export const CAMPUS_MARKERS: readonly CampusMarkerDefinition[] = [
  {
    node: 'SEB',
    fallback: [42.41, 8.52, -102.79],
    kicker: 'Building',
    title: 'SEB',
    hint: 'Scan coming soon · details',
    room: null,
  },
  {
    node: 'TEB',
    fallback: [48.9, 5.77, 56.8],
    kicker: 'Building',
    title: 'TEB',
    hint: 'Scan coming soon · details',
    room: null,
  },
  {
    node: 'ACEB',
    fallback: [-31.58, 5.05, 77.92],
    kicker: 'LiDAR scan',
    title: 'ACEB 1420',
    hint: 'Click to step inside',
    room: 'aceb-1420',
  },
];

/** Ground-plane WASD movement speed, in world units per second. */
export const WASD_MOVE_SPEED = 36;

/** The room is much smaller, so it uses a slower navigation speed. */
export const ROOM_WASD_MOVE_SPEED = 6;
