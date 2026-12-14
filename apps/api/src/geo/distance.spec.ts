import { distanceBand, metersBetween, roundMeters } from './distance';

describe('metersBetween', () => {
  it('measures Baner to Aundh at about 2.2 km', () => {
    const baner = { lat: 18.559, lng: 73.7868 };
    const aundh = { lat: 18.558, lng: 73.8075 };
    expect(metersBetween(baner, aundh)).toBeGreaterThan(2_150);
    expect(metersBetween(baner, aundh)).toBeLessThan(2_250);
  });

  it('is 0 for the same point', () => {
    expect(metersBetween({ lat: 18.5, lng: 73.8 }, { lat: 18.5, lng: 73.8 })).toBe(0);
  });
});

describe('distanceBand', () => {
  it.each([
    [0, true, 'same_area'],
    [1_200, true, 'same_area'],
    [1_999, false, 'under_2km'],
    [2_000, false, 'under_5km'],
    [9_999, false, 'under_10km'],
    [10_000, false, 'farther'],
    [150_000, false, 'farther'],
  ] as const)('puts %d m (same area: %s) in %s', (meters, sameArea, band) => {
    expect(distanceBand(meters, sameArea)).toBe(band);
  });
});

describe('roundMeters', () => {
  it('rounds to the step', () => {
    expect(roundMeters(1_234, 50)).toBe(1_250);
    expect(roundMeters(1_224, 50)).toBe(1_200);
    expect(roundMeters(2_249, 100)).toBe(2_200);
  });
});
