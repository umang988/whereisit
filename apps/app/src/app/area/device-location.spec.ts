import { classifyLocationError, DeviceLocation } from './device-location';

describe('classifyLocationError', () => {
  it.each([
    [{ code: 1, message: 'User denied Geolocation' }, 'denied'],
    [{ code: 'OS-PLUG-GLOC-0003' }, 'denied'],
    [{ code: 'OS-PLUG-GLOC-0007' }, 'off'],
    [{ code: 'OS-PLUG-GLOC-0017' }, 'off'],
    [{ code: 3, message: 'Timeout expired' }, 'unavailable'],
    [new Error('boom'), 'unavailable'],
    [null, 'unavailable'],
  ])('%j is %s', (error, kind) => {
    expect(classifyLocationError(error).kind).toBe(kind);
  });
});

describe('DeviceLocation in the browser', () => {
  const original = Object.getOwnPropertyDescriptor(navigator, 'geolocation');

  function stubGeolocation(getCurrentPosition: Geolocation['getCurrentPosition']) {
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition } as Partial<Geolocation>,
    });
  }

  afterEach(() => {
    if (original) Object.defineProperty(navigator, 'geolocation', original);
    else delete (navigator as { geolocation?: Geolocation }).geolocation;
  });

  it('asks for a coarse position and returns it', async () => {
    const getCurrentPosition = vi.fn<Geolocation['getCurrentPosition']>((success) =>
      success({ coords: { latitude: 18.56, longitude: 73.79 } } as GeolocationPosition),
    );
    stubGeolocation(getCurrentPosition);
    expect(await new DeviceLocation().locate()).toEqual({
      kind: 'found',
      point: { lat: 18.56, lng: 73.79 },
    });
    expect(getCurrentPosition.mock.calls[0][2]).toMatchObject({ enableHighAccuracy: false });
  });

  it('asks for a fresh, precise position to pin a place, with its accuracy', async () => {
    const getCurrentPosition = vi.fn<Geolocation['getCurrentPosition']>((success) =>
      success({ coords: { latitude: 18.5591, longitude: 73.7868, accuracy: 12 } } as GeolocationPosition),
    );
    stubGeolocation(getCurrentPosition);
    expect(await new DeviceLocation().locatePrecise()).toEqual({
      kind: 'found',
      point: { lat: 18.5591, lng: 73.7868 },
      accuracyMeters: 12,
    });
    expect(getCurrentPosition.mock.calls[0][2]).toMatchObject({
      enableHighAccuracy: true,
      maximumAge: 0,
    });
  });

  it('reports a refusal as denied', async () => {
    stubGeolocation((_success, failure) => failure?.({ code: 1 } as GeolocationPositionError));
    expect(await new DeviceLocation().locate()).toEqual({ kind: 'denied' });
  });

  it('is unavailable when the browser has no geolocation', async () => {
    // jsdom has no geolocation, like some embedded browsers.
    expect('geolocation' in navigator).toBe(false);
    expect(await new DeviceLocation().locate()).toEqual({ kind: 'unavailable' });
    expect(await new DeviceLocation().locatePrecise()).toEqual({ kind: 'unavailable' });
  });
});
