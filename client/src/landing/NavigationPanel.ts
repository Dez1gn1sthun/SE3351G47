import { escapeHtml, requireElement } from '../shared/dom';
import {
  describeRoom,
  filterDirectory,
  type Course,
  type DirectoryBuilding,
  type DirectoryRoom,
} from '../shared/directory';

export interface NavigationPanelActions {
  /** Open a scanned room in 3D. */
  onOpenRoom(roomId: string): void;
  /** Open the 3D campus with the camera on a building marker. */
  onFocusBuilding(marker: string): void;
  /** Open the text tour at a building's section. */
  onReadMore(areaId: string): void;
}

/**
 * The navigation panel on the landing page (GS-16): every building and room
 * from content.json, the course codes taught in each room, and a search box
 * that matches a room, a building or a course ("SE 3351", "se3351" and
 * "aceb" all work). Built from native buttons and an input, so it is fully
 * usable with the keyboard; the result count is announced to screen readers.
 */
export class NavigationPanel {
  private readonly root = requireElement<HTMLElement>('#nav-panel');
  private readonly search = requireElement<HTMLInputElement>('#nav-search');
  private readonly clear = requireElement<HTMLButtonElement>('#nav-clear');
  private readonly status = requireElement<HTMLElement>('#nav-status');
  private readonly list = requireElement<HTMLElement>('#nav-list');

  private directory: DirectoryBuilding[] = [];
  private statusTimer = 0;

  constructor(private readonly actions: NavigationPanelActions) {
    this.search.addEventListener('input', () => this.update());
    this.search.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && this.search.value) {
        event.preventDefault();
        this.reset();
      }
    });
    this.clear.addEventListener('click', () => {
      this.reset();
      this.search.focus();
    });
    // One delegated listener: the list is re-rendered on every keystroke.
    this.list.addEventListener('click', (event) => this.onClick(event));
  }

  render(directory: DirectoryBuilding[]): void {
    this.directory = directory;
    this.root.hidden = directory.length === 0;
    this.update();
  }

  /** Shown when content.json could not be loaded: the panel has nothing to list. */
  disable(): void {
    this.root.hidden = true;
  }

  private reset(): void {
    this.search.value = '';
    this.update();
  }

  private update(): void {
    const query = this.search.value.trim();
    const results = filterDirectory(this.directory, query);
    this.clear.hidden = query.length === 0;

    if (results.length === 0) {
      this.list.innerHTML = `<li class="nav-empty">No room, building or course matches “${escapeHtml(query)}”.
        Try a course code such as <kbd>SE 3351</kbd> or a building such as <kbd>ACEB</kbd>.</li>`;
    } else {
      this.list.innerHTML = results.map((building) => renderBuilding(building, query)).join('');
    }
    this.announce(query, results);
  }

  private announce(query: string, results: DirectoryBuilding[]): void {
    window.clearTimeout(this.statusTimer);
    const rooms = results.reduce((sum, b) => sum + b.rooms.length, 0);
    const places = results.reduce((sum, b) => sum + b.places.length, 0);
    const text = !query
      ? `${results.length} buildings, ${rooms} ${rooms === 1 ? 'room' : 'rooms'} in 3D`
      : results.length === 0
        ? 'No matches'
        : `${rooms} ${rooms === 1 ? 'room' : 'rooms'} and ${places} ${places === 1 ? 'place' : 'places'} match`;
    // Debounced so a screen reader is not interrupted on every keystroke.
    this.statusTimer = window.setTimeout(() => {
      this.status.textContent = text;
    }, query ? 400 : 0);
  }

  private onClick(event: Event): void {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-action]') : null;
    if (!target) return;
    const { action, value } = target.dataset;
    if (!value) return;
    if (action === 'open-room') this.actions.onOpenRoom(value);
    else if (action === 'focus') this.actions.onFocusBuilding(value);
    else if (action === 'read') this.actions.onReadMore(value);
    else if (action === 'course') {
      this.search.value = value;
      this.update();
      this.search.focus();
    }
  }
}

function renderBuilding(building: DirectoryBuilding, query: string): string {
  const headingId = `nav-b-${building.id || 'other'}`;
  const actions = [
    building.marker
      ? `<button type="button" class="nav-link" data-action="focus" data-value="${escapeHtml(building.marker)}"
           aria-label="Show ${escapeHtml(building.code)} on the 3D campus">Show on campus</button>`
      : '',
    building.area
      ? `<button type="button" class="nav-link" data-action="read" data-value="${escapeHtml(building.area)}"
           aria-label="Read about ${escapeHtml(building.name)} in the text tour">Read more</button>`
      : '',
  ].join('');

  const rooms = building.rooms.length
    ? `<ul class="nav-rooms" aria-label="Rooms in ${escapeHtml(building.code)}">${building.rooms.map((room) => renderRoom(room, building)).join('')}</ul>`
    : query
      ? ''
      : `<p class="nav-soon">No rooms scanned yet. Room scans for ${escapeHtml(building.code)} are coming soon.</p>`;

  const places = building.places.length
    ? `<details class="nav-places"${query ? ' open' : ''}>
         <summary>${building.places.length} ${building.places.length === 1 ? 'place' : 'places'} to know</summary>
         <ul>${building.places
           .map((place) => `<li><strong>${escapeHtml(place.title)}</strong> ${escapeHtml(place.text)}</li>`)
           .join('')}</ul>
       </details>`
    : '';

  return `
    <li class="nav-building">
      <section aria-labelledby="${headingId}">
        <h3 id="${headingId}">
          ${building.code ? `<span class="nav-code">${escapeHtml(building.code)}</span>` : ''}
          ${escapeHtml(building.name)}
        </h3>
        ${building.summary ? `<p class="nav-summary">${escapeHtml(building.summary)}</p>` : ''}
        ${actions ? `<div class="nav-actions">${actions}</div>` : ''}
        ${rooms}
        ${places}
      </section>
    </li>`;
}

function renderRoom(room: DirectoryRoom, building: DirectoryBuilding): string {
  const meta = describeRoom(room);
  return `
    <li class="nav-room">
      <div class="nav-room__head">
        <div>
          <strong class="nav-room__name">${escapeHtml(room.name)}</strong>
          ${meta ? `<span class="nav-room__meta">${escapeHtml(meta)}</span>` : ''}
        </div>
        <button type="button" class="btn btn-primary btn-sm" data-action="open-room" data-value="${escapeHtml(room.id)}"
          aria-label="Open ${escapeHtml(room.name)} in 3D">Open in 3D</button>
      </div>
      ${renderCourses(room.courses, room.name, building.code)}
    </li>`;
}

function renderCourses(courses: Course[], roomName: string, buildingCode: string): string {
  if (!courses.length) {
    return `<p class="nav-courses nav-courses--empty">Course list for ${escapeHtml(roomName)} coming soon.</p>`;
  }
  return `
    <ul class="nav-courses" aria-label="Courses held in ${escapeHtml(roomName)}">
      ${courses
        .map(
          (course) => `<li><button type="button" class="chip" data-action="course" data-value="${escapeHtml(course.code)}"
            title="${escapeHtml(course.name)}" aria-label="${escapeHtml(course.code)}, ${escapeHtml(course.name)}. Show every room for this course">${escapeHtml(course.code)}</button></li>`,
        )
        .join('')}
    </ul>
    <span class="sr-only">in ${escapeHtml(buildingCode)}</span>`;
}
