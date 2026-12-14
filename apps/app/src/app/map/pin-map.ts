import {
  afterNextRender,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { IonIcon } from '@ionic/angular/ion-icon';
import { IonSpinner } from '@ionic/angular/ion-spinner';
import type { LatLng } from '@whereisit/shared-models';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { appSettings } from '../app-settings';
import { MESSAGES } from '../i18n/messages';
import { MapLibreLoader } from './maplibre-loader';

/** Street level: single shops can be told apart. */
export const STREET_ZOOM = 17;

/**
 * A map with a pin in its middle. In `pick` mode the person moves the map
 * under the pin to mark a place (PLACE-01), the usual way on a phone: a fixed
 * pin is easier to aim than a small marker under a finger. In `show` mode the
 * map is still, with the pin on the place.
 */
@Component({
  selector: 'wi-pin-map',
  imports: [IonIcon, IonSpinner],
  template: `
    <div
      class="frame"
      [attr.role]="mode() === 'show' ? 'img' : null"
      [attr.aria-label]="mode() === 'show' ? label() : null"
    >
      <div #canvas class="canvas" [attr.aria-hidden]="mode() === 'show' ? 'true' : null"></div>
      @if (state() === 'ready') {
        <div class="pin" aria-hidden="true">
          <ion-icon name="location" />
        </div>
      } @else if (state() === 'loading') {
        <div class="overlay" role="status">
          <ion-spinner name="crescent" aria-hidden="true" />
          <span class="wi-visually-hidden">{{ m.map.loading }}</span>
        </div>
      } @else {
        <div class="overlay">
          <ion-icon name="map-outline" aria-hidden="true" />
          <p>{{ m.map.failed }}</p>
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .frame {
      position: relative;
      height: var(--wi-map-height, 240px);
      overflow: hidden;
      border-radius: var(--wi-radius-md);
      border: 1px solid var(--wi-color-border);
      background: var(--wi-color-surface-community);
    }
    .canvas {
      position: absolute;
      inset: 0;
    }
    .pin {
      position: absolute;
      left: 50%;
      top: 50%;
      /* The tip of the pin, not its middle, marks the spot. */
      transform: translate(-50%, -100%);
      font-size: 40px;
      line-height: 0;
      color: var(--wi-color-primary);
      filter: drop-shadow(0 2px 2px rgb(0 0 0 / 35%));
      pointer-events: none;
    }
    .overlay {
      position: absolute;
      inset: 0;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: var(--wi-space-2);
      padding: var(--wi-space-4);
      text-align: center;
      color: var(--wi-color-text-muted);
    }
    .overlay ion-icon {
      font-size: 32px;
    }
    .overlay p {
      margin: 0;
    }
  `,
})
export class PinMap {
  protected readonly m = inject(MESSAGES);
  private readonly loader = inject(MapLibreLoader);
  private readonly canvas = viewChild.required<ElementRef<HTMLElement>>('canvas');

  /** Where the map opens, and where it jumps whenever this changes. */
  readonly center = input.required<LatLng>();
  readonly zoom = input(STREET_ZOOM);
  readonly mode = input<'pick' | 'show'>('show');
  /** What the map shows, for screen readers. */
  readonly label = input.required<string>();
  /** Pick mode: where the pin is once the person stops moving the map, or after `moveTo`. */
  readonly moved = output<LatLng>();

  readonly state = signal<'loading' | 'ready' | 'failed'>('loading');

  private map: MapLibreMap | null = null;
  private destroyed = false;

  constructor() {
    afterNextRender(() => void this.create());
    effect(() => {
      const center = this.center();
      untracked(() => this.map?.jumpTo({ center: [center.lng, center.lat] }));
    });
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.map?.remove();
      this.map = null;
    });
  }

  /**
   * Moves the pin to a point, such as the person's location or a search
   * result. The pin counts as moved even when the map couldn't load.
   */
  moveTo(point: LatLng, zoom = STREET_ZOOM): void {
    this.moved.emit(point);
    // MapLibre skips the animation when the device asks for reduced motion.
    this.map?.flyTo({ center: [point.lng, point.lat], zoom });
  }

  /** Shows an area without placing the pin there: the person still moves the map onto the place. */
  showArea(point: LatLng, zoom: number): void {
    this.map?.flyTo({ center: [point.lng, point.lat], zoom });
  }

  private async create(): Promise<void> {
    const picking = this.mode() === 'pick';
    try {
      const maplibre = await this.loader.load();
      if (this.destroyed) return;
      const { lat, lng } = this.center();
      const map = new maplibre.Map({
        container: this.canvas().nativeElement,
        style: appSettings.map.styleUrl,
        center: [lng, lat],
        zoom: this.zoom(),
        interactive: picking,
        // North up and flat: a turned map only confuses where the pin is.
        dragRotate: false,
        // A tap places the pin, so a double tap doesn't also zoom; the buttons and pinch do.
        doubleClickZoom: false,
        pitchWithRotate: false,
        touchPitch: false,
        attributionControl: { compact: true },
      });
      this.map = map;
      if (picking) {
        map.touchZoomRotate.disableRotation();
        map.keyboard.disableRotation();
        // Zoom buttons, for anyone who can't pinch.
        map.addControl(new maplibre.NavigationControl({ showCompass: false }), 'top-right');
        map.getCanvas().setAttribute('aria-label', this.label());
        map.on('moveend', (event: { originalEvent?: unknown }) => {
          // Only the person's own moves: moveTo() has already reported its own.
          if (!event.originalEvent) return;
          const center = map.getCenter();
          this.moved.emit({ lat: center.lat, lng: center.lng });
        });
        // Tapping a spot puts the pin there: the alternative to dragging (WCAG 2.5.7).
        map.on('click', (event: { lngLat: { lat: number; lng: number } }) => {
          const { lat, lng } = event.lngLat;
          this.moved.emit({ lat, lng });
          map.easeTo({ center: [lng, lat] });
        });
      }
      map.once('load', () => this.state.set('ready'));
      // Before the style has loaded, an error means there's no map to show (offline, say).
      map.on('error', () => {
        if (this.state() === 'loading') this.state.set('failed');
      });
      this.followSize(map);
    } catch {
      // No WebGL, or MapLibre couldn't download.
      if (!this.destroyed) this.state.set('failed');
    }
  }

  /** Ionic lays pages out after they're created; the map redraws at its real size. */
  private followSize(map: MapLibreMap): void {
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => map.resize());
    observer.observe(this.canvas().nativeElement);
    map.once('remove', () => observer.disconnect());
  }
}
