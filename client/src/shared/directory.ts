/**
 * The room directory behind the navigation panel (GS-16): every building and
 * every room in content.json, with the courses taught in each room. The landing
 * page, the text-only tour and the campus page all read it through this module,
 * so the three lists can never disagree.
 *
 * Data lives in client/public/content.json:
 *   - `buildings`         one entry per building (code, name, marker, summary)
 *   - `rooms.<id>`        a scanned room; `building`, `kind`, `capacity` and
 *                         `courses` describe it in the directory
 *   - `areas.<area>`      longer description and notable places of a building
 *
 * A room that appears in `rooms` has a 3D scan and can be opened. Places listed
 * under a building's area are described in text only.
 */

export interface Course {
  /** Course code as it appears in the timetable, e.g. "SE 3351". */
  code: string;
  name: string;
}

export interface BuildingEntry {
  /** Short id, also the `building` value on rooms (e.g. "seb"). */
  id: string;
  /** Campus abbreviation (e.g. "SEB"). */
  code: string;
  name: string;
  /** One or two sentences shown in the panel. */
  summary: string;
  /** Empty in eng-campus.glb the campus camera flies to. */
  marker?: string;
  /** Key into `areas` with the long description and notable places. */
  area?: string;
}

export interface DirectoryPlace {
  id: string;
  title: string;
  text: string;
}

export interface DirectoryRoom {
  id: string;
  name: string;
  buildingId: string;
  kind?: string;
  capacity?: number;
  courses: Course[];
}

export interface DirectoryBuilding extends BuildingEntry {
  rooms: DirectoryRoom[];
  places: DirectoryPlace[];
}

/** The parts of content.json the directory reads. Everything is optional so a partial file still renders. */
export interface DirectorySource {
  buildings?: BuildingEntry[];
  rooms?: Record<
    string,
    { name: string; building?: string; kind?: string; capacity?: number; courses?: Course[] }
  >;
  areas?: Record<string, { infoPoints?: { id: string; title: string; text: string }[] }>;
}

/** Joins buildings, rooms and places into one list, in the order buildings are listed. */
export function buildDirectory(source: DirectorySource): DirectoryBuilding[] {
  const rooms = Object.entries(source.rooms ?? {}).map(
    ([id, room]): DirectoryRoom => ({
      id,
      name: room.name,
      buildingId: room.building ?? '',
      kind: room.kind,
      capacity: room.capacity,
      courses: room.courses ?? [],
    }),
  );

  const buildings = (source.buildings ?? []).map(
    (building): DirectoryBuilding => ({
      ...building,
      rooms: rooms.filter((room) => room.buildingId === building.id),
      places: building.area ? (source.areas?.[building.area]?.infoPoints ?? []) : [],
    }),
  );

  // A room whose building is missing still has to be reachable.
  const orphans = rooms.filter((room) => !buildings.some((b) => b.id === room.buildingId));
  if (orphans.length) {
    buildings.push({ id: '', code: '', name: 'Other rooms', summary: '', rooms: orphans, places: [] });
  }
  return buildings;
}

/** Lower-cased, with spaces and dashes dropped, so "se3351", "SE 3351" and "se-3351" all match. */
function normalise(value: string): string {
  return value.toLowerCase().replace(/[\s\-_]+/g, '');
}

/** Whether a room matches a free-text query (room name, kind, building or any course). */
export function roomMatches(room: DirectoryRoom, building: DirectoryBuilding, query: string): boolean {
  const q = normalise(query);
  if (!q) return true;
  const haystack = [
    room.name,
    room.kind ?? '',
    building.code,
    building.name,
    ...room.courses.flatMap((course) => [course.code, course.name]),
  ];
  return haystack.some((text) => normalise(text).includes(q));
}

/** Whether a text-only place matches the query. */
export function placeMatches(place: DirectoryPlace, building: DirectoryBuilding, query: string): boolean {
  const q = normalise(query);
  if (!q) return true;
  return [place.title, place.text, building.code, building.name].some((text) => normalise(text).includes(q));
}

/** Filters the directory, keeping a building only if it or something in it matches. */
export function filterDirectory(directory: DirectoryBuilding[], query: string): DirectoryBuilding[] {
  const q = normalise(query);
  if (!q) return directory;
  return directory
    .map((building) => {
      const buildingHit = [building.code, building.name].some((text) => normalise(text).includes(q));
      return {
        ...building,
        rooms: buildingHit ? building.rooms : building.rooms.filter((r) => roomMatches(r, building, query)),
        places: buildingHit ? building.places : building.places.filter((p) => placeMatches(p, building, query)),
        buildingHit,
      };
    })
    .filter((building) => building.buildingHit || building.rooms.length > 0 || building.places.length > 0)
    .map(({ buildingHit: _hit, ...building }) => building);
}

/** "Tiered lecture hall · 400 seats" */
export function describeRoom(room: DirectoryRoom): string {
  return [room.kind, room.capacity ? `${room.capacity} seats` : ''].filter(Boolean).join(' · ');
}
