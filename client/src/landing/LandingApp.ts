import { campusUrl } from '../shared/routes';
import { Analytics } from './Analytics';
import type { ContentRepository, ProgramLink } from './ContentRepository';
import { buildDirectory } from '../shared/directory';
import { EntryScreen } from './EntryScreen';
import { NavigationPanel } from './NavigationPanel';
import { Preferences } from './Preferences';
import { TextTour } from './TextTour';

/**
 * The landing page. It owns no 3D code: "View campus" navigates to
 * campus.html, which keeps the WebGL bundle and the 13 MB campus model off
 * this page entirely and gives the campus the whole GPU once it opens.
 */
export class LandingApp {
  private readonly analytics = new Analytics();
  private readonly preferences = new Preferences();
  private readonly entry: EntryScreen;
  private readonly textTour: TextTour;
  private readonly navigation: NavigationPanel;

  constructor(private readonly content: ContentRepository) {
    this.entry = new EntryScreen({
      onViewCampus: () => this.openCampus(),
      onOpenRoom: () => this.openCampus({ room: 'aceb-1420' }),
      onTextTour: () => this.openTextTour(),
    });
    this.textTour = new TextTour({
      onViewCampus: () => this.openCampus(),
      onBack: () => this.showEntry(),
    });
    this.navigation = new NavigationPanel({
      onOpenRoom: (room) => this.openCampus({ room }),
      onFocusBuilding: (focus) => this.openCampus({ focus }),
      onReadMore: (area) => this.openTextTour(undefined, area),
    });
  }

  async start(): Promise<void> {
    this.entry.lowPerf = this.preferences.lowPerf;
    this.wireSkipLink();
    this.trackProgramLinks();

    try {
      const content = await this.content.load();
      this.analytics.setEndpoint(content.site.analyticsEndpoint);
      this.applyProgramLink(content.site.programLink);
      const directory = buildDirectory(content);
      this.textTour.render(content.areas, directory);
      this.navigation.render(directory);
    } catch (error) {
      console.error(error);
      this.navigation.disable();
      this.entry.disableTextTour(
        'The text tour could not be loaded. Start the site with "npm run dev" or "npm start" rather than opening the HTML file directly.',
      );
    }
  }

  private openCampus(target: { room?: string; focus?: string } = {}): void {
    const { room, focus } = target;
    if (!supportsWebGL()) {
      this.openTextTour('3D graphics are not available on this device, so here is the text version of the tour.');
      return;
    }
    const lowPerf = this.entry.lowPerf;
    this.preferences.lowPerf = lowPerf;
    this.analytics.track('campus_open', { from: this.currentScreen(), lowPerf, room: room ?? focus ?? 'campus' });
    window.location.assign(campusUrl({ lowPerf, room, focus }));
  }

  private openTextTour(notice?: string, areaId?: string): void {
    this.analytics.track('text_tour_open', { from: this.currentScreen(), area: areaId ?? null });
    this.entry.setVisible(false);
    this.textTour.open(notice, areaId);
  }

  private showEntry(): void {
    this.textTour.setVisible(false);
    this.entry.setVisible(true);
    this.entry.focus();
  }

  private currentScreen(): 'entry' | 'text' {
    return this.textTour.isOpen ? 'text' : 'entry';
  }

  private wireSkipLink(): void {
    document.querySelector('#skip-to-text')?.addEventListener('click', (event) => {
      event.preventDefault();
      this.openTextTour();
    });
  }

  private trackProgramLinks(): void {
    for (const link of document.querySelectorAll<HTMLAnchorElement>('.program-link')) {
      link.addEventListener('click', () =>
        this.analytics.track('program_link_click', { from: this.currentScreen() }),
      );
    }
  }

  private applyProgramLink(programLink: ProgramLink | undefined): void {
    if (!programLink) return;
    for (const link of document.querySelectorAll<HTMLAnchorElement>('.program-link')) {
      link.href = programLink.url;
      link.textContent = programLink.label;
    }
  }
}

/** Cheap probe so devices without WebGL get the text tour instead of a blank page. */
function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}
