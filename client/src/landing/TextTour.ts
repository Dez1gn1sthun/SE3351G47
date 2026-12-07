import { escapeHtml, requireElement } from '../shared/dom';
import { describeRoom, type DirectoryBuilding } from '../shared/directory';
import type { Area, InfoPoint } from './ContentRepository';

export interface TextTourActions {
  onViewCampus(): void;
  onBack(): void;
}

/**
 * Accessible text alternative to the 3D campus (#9, BR-11): every area and
 * point of interest from content.json as plain, screen-reader-friendly HTML.
 */
export class TextTour {
  private readonly root = requireElement<HTMLElement>('#text-tour');
  private readonly content = requireElement<HTMLElement>('#text-content');
  private readonly notice = requireElement<HTMLElement>('#text-notice');

  constructor(actions: TextTourActions) {
    requireElement('#text-to-3d').addEventListener('click', () => actions.onViewCampus());
    requireElement('#text-to-start').addEventListener('click', () => actions.onBack());
  }

  render(areas: Record<string, Area>, directory: DirectoryBuilding[] = []): void {
    this.content.replaceChildren(
      ...(directory.length ? [renderDirectory(directory)] : []),
      ...Object.entries(areas).map(([id, area]) => this.renderArea(id, area)),
    );
    // Info images are optional; drop any that have not been added yet.
    for (const image of this.content.querySelectorAll('img')) {
      image.addEventListener('error', () => image.remove());
    }
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
  }

  /** Shows the tour, optionally with a notice explaining why the user is here. */
  /** Shows the tour, optionally scrolled to one area's section (from the navigation panel). */
  open(notice?: string, areaId?: string): void {
    this.notice.textContent = notice ?? '';
    this.notice.hidden = !notice;
    this.setVisible(true);

    const heading = areaId ? this.content.querySelector<HTMLElement>(`#t-${CSS.escape(areaId)}`) : null;
    if (heading) {
      heading.tabIndex = -1;
      heading.focus();
      heading.scrollIntoView({ block: 'start' });
    } else {
      this.root.focus();
      window.scrollTo(0, 0);
    }
  }

  private renderArea(id: string, area: Area): HTMLElement {
    const headingId = `t-${id}`;
    const points = area.infoPoints ?? [];

    const section = document.createElement('section');
    section.className = 'text-area';
    section.setAttribute('aria-labelledby', headingId);
    section.innerHTML = `
      <h2 id="${escapeHtml(headingId)}">${escapeHtml(area.name)}</h2>
      <p>${escapeHtml(area.description)}</p>
      ${points.length ? `<h3>Points of interest</h3><ul class="text-poi">${points.map(renderPoint).join('')}</ul>` : ''}`;
    return section;
  }
}

function renderPoint(point: InfoPoint): string {
  const image = point.image
    ? `<img src="${escapeHtml(point.image)}" alt="${escapeHtml(point.imageAlt)}" loading="lazy">`
    : '';
  return `
    <li>
      <h4>${escapeHtml(point.title)}</h4>
      ${image}
      <p>${escapeHtml(point.text)}</p>
    </li>`;
}

/**
 * "Rooms and classes": the same list as the navigation panel on the landing
 * page (GS-16), as plain text for screen readers and devices without WebGL.
 */
function renderDirectory(directory: DirectoryBuilding[]): HTMLElement {
  const section = document.createElement('section');
  section.className = 'text-area';
  section.setAttribute('aria-labelledby', 't-rooms');
  section.innerHTML = `
    <h2 id="t-rooms">Rooms and classes</h2>
    <p>Every building in the tour, the rooms that have been scanned, and the courses held in each room.</p>
    <ul class="text-dir">${directory
      .map((building) => {
        const rooms = building.rooms.length
          ? `<ul>${building.rooms
              .map((room) => {
                const meta = describeRoom(room);
                const courses = room.courses.length
                  ? `Courses: ${room.courses.map((c) => `${escapeHtml(c.code)} (${escapeHtml(c.name)})`).join(', ')}.`
                  : 'Course list coming soon.';
                return `<li><strong>${escapeHtml(room.name)}</strong>${meta ? ` — ${escapeHtml(meta)}` : ''}. ${courses}</li>`;
              })
              .join('')}</ul>`
          : '<p>No rooms scanned yet; room scans are coming soon.</p>';
        return `<li><h3>${escapeHtml(building.code ? `${building.code} — ${building.name}` : building.name)}</h3>
          ${building.summary ? `<p>${escapeHtml(building.summary)}</p>` : ''}${rooms}</li>`;
      })
      .join('')}</ul>`;
  return section;
}
