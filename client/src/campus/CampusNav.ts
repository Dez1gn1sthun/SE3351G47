import { escapeHtml, requireElement } from '../shared/dom';
import { buildDirectory, describeRoom, type DirectoryBuilding, type DirectorySource } from '../shared/directory';

export interface CampusNavActions {
  /** Fly the camera to a building's marker. Returns false if the marker is missing. */
  onFocusBuilding(marker: string): boolean;
  /** Fly back to the opening overview. */
  onResetView(): void;
  /** Open a scanned room. */
  onOpenRoom(roomId: string): void;
}

/**
 * The campus page's "Buildings & rooms" panel (GS-16): the same directory as
 * the landing page's navigation panel, but acting in place. Choosing a building
 * flies the camera to its marker; choosing a room steps inside it. Opens with
 * the button in the top-right corner or the B key, and closes with Esc.
 */
export class CampusNav {
  private readonly button = requireElement<HTMLButtonElement>('#campus-nav-btn');
  private readonly panel = requireElement<HTMLElement>('#campus-nav');
  private readonly list = requireElement<HTMLElement>('#campus-nav-list');
  private readonly announcer = requireElement<HTMLElement>('#announcer');

  private directory: DirectoryBuilding[] = [];
  private enabled = false;

  constructor(private readonly actions: CampusNavActions) {
    this.button.addEventListener('click', () => this.toggle());
    this.panel.querySelector('[data-close]')?.addEventListener('click', () => this.close(true));
    this.panel.addEventListener('click', (event) => this.onClick(event));
    window.addEventListener(
      'keydown',
      (event) => {
        if (!this.enabled || event.target instanceof HTMLInputElement) return;
        if (event.code === 'KeyB' && !event.ctrlKey && !event.metaKey && !event.altKey) this.toggle();
        if (event.key === 'Escape' && !this.panel.hidden) {
          event.stopImmediatePropagation();
          this.close(true);
        }
      },
      { capture: true },
    );
  }

  /** Reads buildings and rooms from content.json. The panel stays hidden if that fails. */
  async load(): Promise<void> {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}content.json`, { cache: 'no-cache' });
      if (!response.ok) return;
      this.directory = buildDirectory((await response.json()) as DirectorySource);
      this.render();
    } catch (error) {
      console.error('Could not load the building directory', error);
    }
  }

  /** The panel belongs to the campus view; the room has its own Explore menu. */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled && this.directory.length > 0;
    this.button.hidden = !this.enabled;
    if (!this.enabled) this.close(false);
  }

  /** Opens the panel with one building expanded and in view (used by marker cards). */
  showBuilding(marker: string): void {
    if (!this.directory.length) return;
    this.open();
    const item = this.list.querySelector<HTMLElement>(`[data-marker="${CSS.escape(marker)}"]`);
    if (!item) return;
    item.querySelector('details')?.setAttribute('open', '');
    item.scrollIntoView({ block: 'nearest' });
    item.querySelector<HTMLElement>('summary')?.focus();
  }

  private render(): void {
    this.list.innerHTML = this.directory
      .map((building) => {
        const rooms = building.rooms.length
          ? building.rooms
              .map((room) => {
                const meta = describeRoom(room);
                const courses = room.courses.length
                  ? `<span class="cnav-courses">${room.courses.map((c) => escapeHtml(c.code)).join(' · ')}</span>`
                  : '';
                return `<li><button type="button" class="panel-btn cnav-room" data-action="room" data-value="${escapeHtml(room.id)}">
                    <strong>${escapeHtml(room.name)}</strong>
                    ${meta ? `<span class="cnav-meta">${escapeHtml(meta)}</span>` : ''}
                    ${courses}
                    <span class="cnav-go" aria-hidden="true">Step inside →</span>
                  </button></li>`;
              })
              .join('')
          : '<li class="cnav-soon">Room scans coming soon.</li>';

        const places = building.places.length
          ? `<h4>Places to know</h4><ul class="cnav-places">${building.places
              .map((place) => `<li><strong>${escapeHtml(place.title)}</strong> ${escapeHtml(place.text)}</li>`)
              .join('')}</ul>`
          : '';

        return `
          <li class="cnav-building" data-marker="${escapeHtml(building.marker ?? '')}">
            <details>
              <summary>
                ${building.code ? `<span class="cnav-code">${escapeHtml(building.code)}</span>` : ''}
                <span>${escapeHtml(building.name)}</span>
              </summary>
              <div class="cnav-body">
                ${building.summary ? `<p>${escapeHtml(building.summary)}</p>` : ''}
                ${building.marker ? `<button type="button" class="panel-btn" data-action="focus" data-value="${escapeHtml(building.marker)}">Fly to ${escapeHtml(building.code)}</button>` : ''}
                <h4>Rooms</h4>
                <ul class="panel__list">${rooms}</ul>
                ${places}
              </div>
            </details>
          </li>`;
      })
      .join('');
    // A building's details open on its own fly-to: expanding is a strong hint of interest.
    for (const details of this.list.querySelectorAll<HTMLDetailsElement>('details')) {
      details.addEventListener('toggle', () => {
        if (!details.open) return;
        const marker = details.closest<HTMLElement>('[data-marker]')?.dataset.marker;
        if (marker) this.fly(marker);
      });
    }
  }

  private onClick(event: Event): void {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-action]') : null;
    if (!target) return;
    const { action, value } = target.dataset;
    if (action === 'reset') {
      this.actions.onResetView();
      this.announce('Showing all buildings');
    } else if (action === 'focus' && value) {
      this.fly(value);
    } else if (action === 'room' && value) {
      this.close(false);
      this.actions.onOpenRoom(value);
    }
  }

  private fly(marker: string): void {
    const building = this.directory.find((b) => b.marker === marker);
    if (this.actions.onFocusBuilding(marker)) this.announce(`Flying to ${building?.name ?? marker}`);
  }

  private toggle(): void {
    if (this.panel.hidden) this.open();
    else this.close(true);
  }

  private open(): void {
    if (!this.enabled) return;
    this.panel.hidden = false;
    this.button.setAttribute('aria-expanded', 'true');
    this.panel.querySelector<HTMLElement>('summary, button')?.focus({ preventScroll: true });
  }

  private close(returnFocus: boolean): void {
    const wasOpen = !this.panel.hidden;
    this.panel.hidden = true;
    this.button.setAttribute('aria-expanded', 'false');
    if (wasOpen && returnFocus) this.button.focus({ preventScroll: true });
  }

  private announce(message: string): void {
    this.announcer.textContent = '';
    window.setTimeout(() => {
      this.announcer.textContent = message;
    }, 30);
  }
}
