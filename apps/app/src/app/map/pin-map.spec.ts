import { ApplicationRef, Component, signal, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideIonicAngular } from '@ionic/angular/provide';
import type { LatLng } from '@whereisit/shared-models';
import { appSettings } from '../app-settings';
import { registerIcons } from '../icons';
import { type MapLibre, MapLibreLoader } from './maplibre-loader';
import { PinMap } from './pin-map';

interface FakeEvent {
  originalEvent?: unknown;
  lngLat?: { lat: number; lng: number };
}
type Handler = (event: FakeEvent) => void;

/** Just enough of a MapLibre map to drive PinMap: it records calls and fires events on demand. */
class FakeMap {
  static last: FakeMap | null = null;
  readonly handlers = new Map<string, Handler[]>();
  readonly canvas = document.createElement('canvas');
  center: LatLng;
  removed = false;
  readonly flights: unknown[] = [];
  readonly controls: unknown[] = [];
  readonly touchZoomRotate = { disableRotation: vi.fn() };
  readonly keyboard = { disableRotation: vi.fn() };

  constructor(readonly options: { center: [number, number]; interactive: boolean; style: string }) {
    this.center = { lng: options.center[0], lat: options.center[1] };
    FakeMap.last = this;
  }

  on(type: string, handler: Handler) {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), handler]);
    return this;
  }
  once(type: string, handler: Handler) {
    return this.on(type, handler);
  }
  fire(type: string, event: FakeEvent = {}) {
    for (const handler of this.handlers.get(type) ?? []) handler(event);
  }
  getCenter() {
    return this.center;
  }
  getCanvas() {
    return this.canvas;
  }
  addControl(control: unknown) {
    this.controls.push(control);
  }
  flyTo(options: { center: [number, number] }) {
    this.flights.push(options);
    this.center = { lng: options.center[0], lat: options.center[1] };
  }
  easeTo(options: { center: [number, number] }) {
    this.flights.push(options);
    this.center = { lng: options.center[0], lat: options.center[1] };
  }
  jumpTo(options: { center: [number, number] }) {
    this.center = { lng: options.center[0], lat: options.center[1] };
  }
  resize() {
    // Nothing to redraw.
  }
  remove() {
    this.removed = true;
  }
}

const fakeMapLibre = {
  Map: FakeMap,
  NavigationControl: class {
    constructor(readonly options: unknown) {}
  },
} as unknown as MapLibre;

@Component({
  imports: [PinMap],
  template: `
    @if (shown()) {
      <wi-pin-map [mode]="mode" [center]="center" label="Map of the place" (moved)="moves.push($event)" />
    }
  `,
})
class Host {
  readonly map = viewChild(PinMap);
  readonly shown = signal(true);
  mode: 'pick' | 'show' = 'pick';
  center: LatLng = { lat: 18.559, lng: 73.7868 };
  readonly moves: LatLng[] = [];
}

async function render(mode: 'pick' | 'show', load: () => Promise<MapLibre> = async () => fakeMapLibre) {
  registerIcons();
  FakeMap.last = null;
  TestBed.configureTestingModule({
    imports: [Host],
    providers: [provideIonicAngular(), { provide: MapLibreLoader, useValue: { load: vi.fn(load) } }],
  });
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.mode = mode;
  await settle(fixture);
  return { fixture, host: fixture.componentInstance, element: fixture.nativeElement as HTMLElement };
}

async function settle(fixture: { whenStable(): Promise<unknown>; detectChanges(): void }) {
  await TestBed.inject(ApplicationRef).whenStable();
  for (let turn = 0; turn < 5; turn++) await Promise.resolve();
  fixture.detectChanges();
  await fixture.whenStable();
}

describe('PinMap', () => {
  it('opens an interactive map in pick mode, and shows the pin once the style has loaded', async () => {
    const { fixture, element } = await render('pick');
    const map = FakeMap.last as FakeMap;
    expect(map.options).toMatchObject({
      style: appSettings.map.styleUrl,
      center: [73.7868, 18.559],
      interactive: true,
    });
    expect(map.touchZoomRotate.disableRotation).toHaveBeenCalled();
    expect(map.controls).toHaveLength(1);
    expect(map.canvas.getAttribute('aria-label')).toBe('Map of the place');
    expect(element.querySelector('[role="status"]')).not.toBeNull();
    expect(element.querySelector('.pin')).toBeNull();

    map.fire('load');
    await settle(fixture);
    expect(element.querySelector('.pin')).not.toBeNull();
    expect(element.querySelector('[role="status"]')).toBeNull();
  });

  it('reports where the pin is after the person moves the map, but not after its own moves', async () => {
    const { host } = await render('pick');
    const map = FakeMap.last as FakeMap;
    map.center = { lat: 18.5601, lng: 73.7899 };
    map.fire('moveend', { originalEvent: new Event('touchend') });
    map.fire('moveend', {}); // an animation the app started
    expect(host.moves).toEqual([{ lat: 18.5601, lng: 73.7899 }]);
  });

  it('puts the pin where the person taps, without dragging', async () => {
    const { host } = await render('pick');
    const map = FakeMap.last as FakeMap;
    map.fire('click', { lngLat: { lat: 18.5605, lng: 73.788 } });
    map.fire('moveend', {}); // the map easing to the tapped spot
    expect(host.moves).toEqual([{ lat: 18.5605, lng: 73.788 }]);
    expect(map.flights).toEqual([{ center: [73.788, 18.5605] }]);
  });

  it('moves the pin to a point, flying the map there', async () => {
    const { host } = await render('pick');
    host.map()?.moveTo({ lat: 18.56, lng: 73.79 }, 18);
    expect(host.moves).toEqual([{ lat: 18.56, lng: 73.79 }]);
    expect((FakeMap.last as FakeMap).flights).toEqual([{ center: [73.79, 18.56], zoom: 18 }]);
  });

  it('shows an area without placing the pin', async () => {
    const { host } = await render('pick');
    host.map()?.showArea({ lat: 18.559, lng: 73.7868 }, 15);
    expect(host.moves).toEqual([]);
    expect((FakeMap.last as FakeMap).flights).toEqual([{ center: [73.7868, 18.559], zoom: 15 }]);
  });

  it('shows a still map in show mode, described for screen readers', async () => {
    const { element } = await render('show');
    const map = FakeMap.last as FakeMap;
    expect(map.options.interactive).toBe(false);
    expect(map.controls).toHaveLength(0);
    expect(element.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('Map of the place');
  });

  it('says the map could not load when the style fails, and still moves the pin', async () => {
    const { fixture, host, element } = await render('pick');
    const map = FakeMap.last as FakeMap;
    map.fire('error');
    await settle(fixture);
    expect(element.textContent).toContain("The map couldn't load.");

    host.map()?.moveTo({ lat: 18.56, lng: 73.79 });
    expect(host.moves).toEqual([{ lat: 18.56, lng: 73.79 }]);
  });

  it('says the map could not load when MapLibre itself cannot', async () => {
    const { element } = await render('pick', () => Promise.reject(new Error('No WebGL')));
    expect(element.textContent).toContain("The map couldn't load.");
  });

  it('removes the map when it goes away', async () => {
    const { fixture, host } = await render('show');
    host.shown.set(false);
    await settle(fixture);
    expect((FakeMap.last as FakeMap).removed).toBe(true);
  });
});
