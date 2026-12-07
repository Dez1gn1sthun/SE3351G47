import * as THREE from 'three';
import type { CampusOptions } from '../shared/routes';
import { requireElement } from '../shared/dom';
import { CampusNav } from './CampusNav';
import { CampusView } from './CampusView';
import { LoaderOverlay } from './LoaderOverlay';
import { RoomView } from './RoomView';
import { RoomTour, loadRoomContent } from './RoomTour';
import { CAMPUS_MARKERS, ROOMS } from './config';
import type { Mode } from './types';

/**
 * The 3D campus page: one WebGL renderer shared by two scenes.
 *
 * - `campus` — the orbitable campus model with one marker per building in
 *              `CAMPUS_MARKERS`.
 * - `room`   — the LiDAR scan of a room, loaded when its marker is clicked and
 *              disposed again when the user leaves it.
 */
export class CampusApp {

  // Get references to the HTML elements used by the campus interface.
  private readonly canvas = requireElement<HTMLCanvasElement>('#scene');
  private readonly signTemplate = requireElement<HTMLTemplateElement>('#sign-template');
  private readonly hud = requireElement<HTMLElement>('#hud');
  private readonly roomBar = requireElement<HTMLElement>('#room-bar');
  private readonly roomHint = requireElement<HTMLElement>('#room-hint');
  private readonly roomTitle = requireElement<HTMLElement>('#room-title');
  private readonly roomKicker = requireElement<HTMLElement>('#room-kicker');
  private readonly backButton = requireElement<HTMLButtonElement>('#back');

  // Objects responsible for rendering and displaying the 3D content.
  private readonly renderer: THREE.WebGLRenderer;
  private readonly campus: CampusView;
  private readonly loader: LoaderOverlay;

  /** Buildings & rooms panel (GS-16). */
  private readonly nav: CampusNav;

  // Holds the room view when it has been loaded.
  // null means that the room scene is not currently loaded.
  private room: RoomView | null = null;

  /** Information points, Explore menu and minimap for the open room. */
  private tour: RoomTour | null = null;

  // Tracks which scene is currently being displayed.
  private mode: Mode = 'campus';

  // Tracks whether the campus model has finished loading.
  private campusLoaded = false;

  // Prevents multiple room-loading operations from running at once.
  private busy = false;

  /** Marker cards on screen, keyed by the empty that anchors them. */
  private readonly cards = new Map<string, HTMLElement>();

  /** Room the user last asked for, so Retry knows what to load again. */
  private requestedRoom: string | null = null;

  // Stores the timestamp of the previous animation frame.
  private previousFrame = performance.now();

  /**
   * Initializes the campus application.
   * Creates the WebGL renderer, campus scene and loading overlay.
   */
  constructor(private readonly options: CampusOptions) {
    // Create the renderer using the selected performance settings.
    this.renderer = createRenderer(this.canvas, options);

    // Set up the 3D campus view using the canvas and renderer.
    this.campus = new CampusView(this.canvas, this.renderer);

    // Create the loading overlay and connect its retry button.
    this.loader = new LoaderOverlay(() => this.retry());

    // Navigation panel: fly to a building, or step into one of its rooms.
    this.nav = new CampusNav({
      onFocusBuilding: (marker) => this.campus.focusMarker(marker),
      onResetView: () => this.campus.resetView(),
      onOpenRoom: (roomId) => void this.openRoom(roomId),
    });
  }

  /**
   * Starts the application.
   * Connects event listeners, adjusts the display size,
   * starts the animation loop and loads the campus model.
   */
  start(): void {
    this.wireEvents();
    this.resize();

    // Start continuously updating and rendering the active scene.
    requestAnimationFrame(this.frame);

    // Begin loading the campus model without blocking this method.
    void this.loadCampus();
  }

  /* ------------------------------------------------------------------ flow */

  /**
   * Loads the 3D campus model.
   * Displays loading progress and reveals the campus interface
   */
  private async loadCampus(): Promise<void> {
    this.loader.open('Loading campus');

    try {
      // Wait for the campus model to finish loading.
      await this.campus.load(this.loader.setProgress);

      // Record that the campus is available for future use.
      this.campusLoaded = true;

      // Hide the loading overlay and display the campus interface.
      this.loader.close();
      this.hud.hidden = false;
      this.attachMarkerCards();

      // Reveal the interactive markers over their buildings.
      this.campus.revealMarkers();

      // Position the marker cards at their buildings on the 3D model.
      this.campus.positionLabels();

      // The directory is small; load it after the model so it never delays first paint.
      void this.nav.load().then(() => this.nav.setEnabled(this.mode === 'campus'));

      // Entry-screen area choice: go straight into that room, or fly to a building.
      if (this.options.room) void this.openRoom(this.options.room);
      else if (this.options.focus && !this.campus.focusMarker(this.options.focus)) {
        console.warn(`No building marker "${this.options.focus}" to focus on.`);
      }
    } catch (error) {
      // Display an error message if the campus model cannot load.
      this.loader.showError(error);
    }
  }

  /**
   * Builds one card per marker from the `<template>` in campus.html, so the copy
   * and the markup stay in HTML. A marker whose building has no scan yet still
   * gets a card: it names the building and says the room is not ready.
   */
  private attachMarkerCards(): void {
    if (this.cards.size > 0) return;

    for (const definition of CAMPUS_MARKERS) {
      const card = this.signTemplate.content.firstElementChild?.cloneNode(true);
      if (!(card instanceof HTMLElement)) continue;

      card.querySelector('.sign__kicker')!.textContent = definition.kicker;
      card.querySelector('.sign__title')!.textContent = definition.title;
      card.querySelector('.sign__hint-text')!.textContent = definition.hint;

      const room = definition.room;
      if (room) {
        card.setAttribute('aria-label', `Open the room scan of ${definition.title}`);
        card.addEventListener('click', () => void this.openRoom(room));
        card.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            void this.openRoom(room);
          }
        });
      } else {
        // No scan yet: the card flies to the building and opens its details
        // (description, notable places) in the Buildings & rooms panel.
        const node = definition.node;
        const showDetails = (): void => {
          this.campus.focusMarker(node);
          this.nav.showBuilding(node);
        };
        card.classList.add('sign--soon');
        card.setAttribute('aria-label', `${definition.title}: room scan coming soon. Show building details`);
        card.addEventListener('click', showDetails);
        card.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            showDetails();
          }
        });
      }

      document.body.append(card);
      this.cards.set(definition.node, card);
      this.campus.attachLabel(definition.node, card);
    }
  }

  /**
   * Loads and opens the room scan behind a marker (a key in `ROOMS`).
   * Prevents duplicate loading and ignores requests if the room
   * is already being displayed.
   */
  private async openRoom(roomId: string): Promise<void> {
    if (this.busy || this.mode === 'room') return;

    const room = ROOMS[roomId];
    if (!room) {
      console.error(`No room "${roomId}" in ROOMS (client/src/campus/config.ts).`);
      return;
    }

    // Indicate that a room-loading operation is in progress.
    this.busy = true;
    this.requestedRoom = roomId;
    this.loader.open(`Loading ${room.title} scan`);

    // Create a new room view and adjust it to the current window size.
    const next = new RoomView(this.canvas);
    next.resize(window.innerWidth, window.innerHeight);

    try {
      // Load the room scan and report its progress to the loading overlay.
      await next.load(room.model, this.loader.setProgress);

      // Store the loaded room and switch the application to room mode.
      this.room = next;
      this.mode = 'room';

      const content = await loadRoomContent(roomId);
      if (content) this.tour = new RoomTour(next, content);

      // Name the room in the room bar.
      this.roomTitle.textContent = room.title;
      this.roomKicker.textContent = `${room.kicker} · ${room.credit}`;

      // Hide the campus interface and display the room controls.
      this.setRoomUiVisible(true);

      // Close the loading overlay and move keyboard focus to the back button.
      this.loader.close();
      this.backButton.focus({ preventScroll: true });
    } catch (error) {
      // Dispose of the partially loaded room if loading fails.
      next.dispose();

      // Display the loading error and allow the user to retry.
      this.loader.showError(error);
    } finally {
      // Allow another loading attempt regardless of whether loading succeeded.
      this.busy = false;
    }
  }

  /**
   * Closes the room view and returns to the 3D campus.
   * Releases the room's resources when leaving the scene.
   */
  private closeRoom(): void {
    // Do nothing if the application is not currently displaying the room.
    if (this.mode !== 'room') return;

    // Switch back to the campus scene.
    this.mode = 'campus';

    // Dispose of the room scene and release its resources.
    this.tour?.dispose();
    this.tour = null;
    this.room?.dispose();
    this.room = null;

    // Restore the campus interface and hide the room controls.
    this.setRoomUiVisible(false);

    // Return keyboard focus to the marker that opened the room.
    this.campus.positionLabels();
    const marker = CAMPUS_MARKERS.find((definition) => definition.room === this.requestedRoom);
    this.cards.get(marker?.node ?? '')?.focus({ preventScroll: true });
  }

  /**
   * Retries loading whichever scene previously failed.
   * Loads the campus if it has not loaded yet;
   * otherwise, retries the room scan the user asked for.
   */
  private retry(): void {
    if (!this.campusLoaded) void this.loadCampus();
    else if (this.requestedRoom) void this.openRoom(this.requestedRoom);
  }

  /**
   * Controls which HTML interface elements are visible.
   *
   * When in the room, the campus markers and HUD are hidden.
   * When back on campus, the room controls are hidden.
   */
  private setRoomUiVisible(inRoom: boolean): void {
    for (const card of this.cards.values()) card.hidden = inRoom;
    this.hud.hidden = inRoom;
    this.roomBar.hidden = !inRoom;
    this.roomHint.hidden = !inRoom;
    this.nav.setEnabled(!inRoom);
  }

  /* ---------------------------------------------------------------- events */

  /**
   * Connects user interactions to their corresponding functions.
   * Handles window resizing, the back button and leaving the room.
   */
  private wireEvents(): void {
    // Resize the 3D display whenever the browser window changes size.
    window.addEventListener('resize', this.resize);

    // Return to the campus when the back button is clicked.
    this.backButton.addEventListener('click', () => this.closeRoom());

    // Allow the Escape key to return to the campus from the room.
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.mode === 'room') this.closeRoom();
    });
  }

  /**
   * Updates the renderer and both views when the window is resized.
   * Also repositions the campus markers if the campus scene is active.
   */
  private readonly resize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;

    // Update the renderer to match the new window dimensions.
    this.renderer.setSize(width, height, false);

    // Resize the campus and room views.
    this.campus.resize(width, height);
    this.room?.resize(width, height);

    // Recalculate the markers' screen positions when displaying the campus.
    if (this.mode === 'campus') this.campus.positionLabels();
  };

  /* ------------------------------------------------------------------ loop */

  /**
   * Main animation loop.
   * Updates and renders whichever scene is currently active.
   */
  private readonly frame = (now: number): void => {
    // Calculate the time elapsed since the previous frame.
    // Limit the maximum time step to prevent large jumps after tab inactivity.
    const dt = Math.min((now - this.previousFrame) / 1000, 0.1);
    this.previousFrame = now;

    if (this.mode === 'room' && this.room) {
      // Apply room navigation before tour glides so WASD can cancel a glide.
      this.room.update(dt);
      this.tour?.update(dt);
      this.renderer.render(this.room.scene, this.room.camera);
    } else {
      // Update the campus scene and reposition the interactive markers.
      this.campus.update(dt);
      this.campus.positionLabels();

      // Render the campus using the campus camera.
      this.renderer.render(this.campus.scene, this.campus.camera);
    }

    // Schedule the next animation frame to keep the scene updating.
    requestAnimationFrame(this.frame);
  };
}

/**
 * Creates and configures the Three.js WebGL renderer.
 *
 * Low-performance mode (BR-09, selected on the landing page)
 * reduces GPU workload by disabling antialiasing and shadows
 * and using a lower-resolution rendering buffer.
 */
function createRenderer(canvas: HTMLCanvasElement, options: CampusOptions): THREE.WebGLRenderer {

  // Create the WebGL renderer and apply the selected performance settings.
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !options.lowPerf,
    alpha: true,
    powerPreference: options.lowPerf ? 'low-power' : 'default',
  });

  // Set the rendering resolution.
  renderer.setPixelRatio(options.lowPerf ? 1 : Math.min(window.devicePixelRatio, 2));

  // Use the sRGB colour space for accurate colour display.
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  // Apply filmic tone mapping to improve the appearance of lighting and colours.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  // Enable shadows only when low-performance mode is disabled.
  renderer.shadowMap.enabled = !options.lowPerf;

  // Select a soft shadow algorithm for smoother shadow edges.
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  return renderer;
}
