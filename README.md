# Western Engineering · Virtual Explorer

A landing page plus an orbitable 3D model of Western University's engineering
buildings. A marker on each building hangs off an empty in the model: the one on
**ACEB** opens a LiDAR scan of room 1420, and clicking it puts you inside.
Markers on **TEB** and **SEB** name their building until a room scan exists for
them.

Built with TypeScript, Vite and Three.js. No framework.

The site has two pages, served from one server on one port:

| Page | URL | What it is |
| --- | --- | --- |
| Landing | `/` | Entry screen, low-performance toggle, accessible text-only tour. No 3D code. |
| Campus | `/campus.html` | The 3D campus and the ACEB 1420 room scan. |

"View campus" navigates from the landing page to the campus page rather than
embedding it. The landing page never downloads three.js or the models, and the
campus gets the whole GPU and window once it opens.

## Running it

Needs Node.js 20.19+ (the TypeScript has to be compiled).

```bash
npm install
npm run dev        # development: live reload at http://localhost:5173
npm start          # production: build, then serve dist/ at http://localhost:8080
```

| Script | What it does |
| --- | --- |
| `npm run dev` | Vite dev server with hot reload, serving both pages. |
| `npm start` | `npm run build` then `npm run serve`. |
| `npm run build` | Type-checks, then writes the static site to `dist/`. |
| `npm run serve` | Serves an existing `dist/` with the Node server in `server/node/`. |
| `npm run typecheck` | Type-checks the client and the Vite config without building. |

Pick another port with `PORT=3000 npm run serve` (PowerShell:
`$env:PORT=3000; npm run serve`).

### Serving with Python instead

Once `dist/` has been built, it can be served with only the Python standard
library (3.8+). This is useful on a machine without Node:

```bash
python3 server/python/server.py              # http://localhost:8080
python3 server/python/server.py --port 3000
python3 server/python/server.py --build      # runs "npm run build" first
```

On Windows, use `python` instead of `python3`.

Both servers send explicit MIME types (`.glb` as `model/gltf-binary`, `.js` as
`text/javascript` even when the Windows registry says otherwise), a
`Content-Length` for the loading bar, and long-lived cache headers for Vite's
fingerprinted `/assets/` files.

`dist/` uses a relative base (`./`), so it can also be dropped on any static
host, including GitHub Pages under a subpath.

## Layout

```text
client/                     everything the browser loads (Vite root)
  index.html                landing page markup
  campus.html               3D campus markup: canvas, marker card template, HUD, loader
  public/                   copied to dist/ as-is
    content.json            editable landing-page copy and text-tour content
    favicon.svg
    models/                 eng-campus.glb, aceb-1420.glb
  src/
    landing/
      main.ts               entry point for index.html
      LandingApp.ts         wires the screens, analytics and navigation
      EntryScreen.ts        the first screen (View campus / Text-only tour)
      TextTour.ts           accessible text alternative built from content.json
      ContentRepository.ts  loads and types content.json
      Analytics.ts          non-personal event tracking, honours Do Not Track
      Preferences.ts        localStorage-backed settings (low-performance mode)
    campus/
      main.ts               entry point for campus.html
      CampusApp.ts          renderer, mode switching, load/error flow, loop
      LoaderOverlay.ts      progress / error / retry overlay
      CampusView.ts         campus scene, camera framing, building markers + projection
      RoomView.ts           interior scan scene and disposal
      config.ts             model paths, building markers, rooms, copy
      types.ts
    shared/
      dom.ts                element lookup and HTML escaping
      routes.ts             page URLs and the query parameters between them
    styles/
      landing.css
      campus.css
server/
  node/index.mjs            `npm run serve` entry point
  node/StaticServer.mjs     dependency-free static file server
  python/server.py          standard-library equivalent
scripts/                    empty injection for the glb and the .blend
blender/Eng.blend           source of the campus model
docs/reference/             reference render of the campus model
```

## Landing page

- **Content.** Everything editable (program link, areas, points of interest,
  optional images) is in `client/public/content.json`. Images go in
  `client/public/images/info/`; any that are missing are hidden automatically.
- **Low-performance mode.** The checkbox is remembered in localStorage and
  passed to the campus as `campus.html?lowperf=1`. That drops antialiasing,
  shadows and the high-DPI backbuffer.
- **No WebGL.** If the device can't create a WebGL context, "View campus" opens
  the text tour with a notice instead of a blank page.
- **Analytics.** Event name, elapsed time and coarse context only: no IDs, no
  cookies. Events are sent to `site.analyticsEndpoint` if it is set, and
  otherwise logged to the console.

## Navigation panel

Both pages list every building and room from `client/public/content.json`
(`client/src/shared/directory.ts` joins them):

- **Landing page: "Find a room".** Each building with its summary, its
  scanned rooms (kind, capacity, course codes) and notable places. The search
  box matches a course code (`SE 3351`, `se3351`), a room or a building.
  "Open in 3D" goes straight into the room, "Show on campus" opens the campus
  with the camera on that building (`campus.html?focus=SEB`), and "Read more"
  opens the text tour at that building's section.
- **Text-only tour.** The same list, as plain text, under "Rooms and classes".
- **Campus page: "Buildings & rooms"** (top right, or press `B`). Opening a
  building flies the camera to its marker; a room steps inside it. Clicking the
  TEB or SEB marker card opens that building's details here.

To list the classes held in a room, add entries to its `courses` in
`content.json`:

```json
"rooms": { "aceb-1420": { "courses": [{ "code": "ES 1050", "name": "Foundational Engineering Practice" }] } }
```

A new room appears in every list as soon as it is added to `rooms` with a
`building` id that matches an entry in `buildings`.

## How the campus works

- **Campus.** `models/eng-campus.glb` is a photogrammetry scan of the precinct
  with one empty per marker. It is framed to the marked buildings on load, then
  handed to `OrbitControls`. The camera re-fits if the window is resized before
  the user starts orbiting, so portrait phones get a workable framing instead of
  a cropped one.
- **Markers.** `CAMPUS_MARKERS` in `config.ts` lists one entry per building:
  the empty it hangs from, its card copy, and the room it opens (or `null`).
  Each frame the empty's world position is projected to screen space and a DOM
  card is moved to that point (see `CampusView.positionLabels`). A card is
  hidden rather than clipped when its anchor leaves the viewport, and cards that
  overlap stack by depth. In the scene itself, a pulsing ring is dropped onto
  the surface under each anchor with a downward raycast, because the scan's
  ground is not flat.
- **Look.** The scan ships unlit (`KHR_materials_unlit`) with its shading baked
  into 350 small textures, so `CampusView` leaves those materials alone: the
  blockout-era tuning (sky-gradient environment, contact occlusion, mottling,
  glazing probe) only runs on lit materials, and still applies if the blockout
  model is ever brought back.
- **Room.** Clicking the ACEB marker lazily loads `models/aceb-1420.glb` (20 MB)
  into a second scene and derives an eye point from the scan's bounding box.
  Leaving the room disposes the geometry and textures to give the GPU memory
  back. Reopening it re-fetches from the HTTP cache.

Controls: drag to orbit, right-drag to pan, scroll to zoom, and hold W/A/S/D
to move the orbit point across the ground plane relative to the camera. In the
room, drag to look around, scroll to move, and use W/A/S/D for the same
ground-plane movement; press `Esc` (or the Campus button) to leave.
"← Back to start" in the top-left corner returns to the landing page.

## Moving and adding markers

The campus model carries one empty per marked building: `ACEB`, `SEB`, `TEB`
(glTF coordinates, Y up, metres). Move one in Blender and re-export, or patch the
export directly:

```bash
npm run sign -- client/public/models/eng-campus.glb SEB:42.41,8.52,-102.79
```

The third argument is `NAME:x,y,z`; give only `x,y,z` and the node is called
`sign`. The script is idempotent: if the node already exists, it moves it, and it
leaves every byte of geometry, material and texture data untouched.

To add another building, drop its room scan in `client/public/models/`, add it to
`ROOMS` in `client/src/campus/config.ts`, and add an entry to `CAMPUS_MARKERS`
pointing at the empty's name with that room id. A marker whose `room` is `null`
still renders, with a card that says the scan is coming soon.

If an empty goes missing (a re-export that skipped it), the marker falls back to
the coordinates in `CAMPUS_MARKERS` and the app logs an error. Each marker keeps
its own `fallback`, so a broken export never drags a marker onto another
building.

Dev helpers, which are stripped from production builds: append `?nodes` to
`campus.html` to draw every node name on screen, or `?sign=x,y,z` (the marker
that has a room) / `?sign=SEB:x,y,z` (a named one) to try a position without
re-exporting.

## Assets

| File | Size | Notes |
| --- | --- | --- |
| `client/public/models/eng-campus.glb` | 15 MB | campus photogrammetry scan, 1 mesh (350 unlit primitives) + `ACEB`/`SEB`/`TEB` empties |
| `client/public/models/aceb-1420.glb` | 20 MB | Scaniverse LiDAR scan, single mesh, 245k vertices |
| `blender/Eng.blend` | 480 MB | blockout scene behind the previous campus model; the shipped scan is a separate export |

Committed as plain binaries. Both files are well under GitHub's 100 MB limit,
so LFS isn't worth the setup cost here. `*.blend1` backups are ignored.
