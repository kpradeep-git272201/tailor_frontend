import { describe, it, expect } from 'vitest';
import { distanceKm, formatDistance, isValidPoint, sortByDistance, tailorDistance } from './geo.utils';

const AGRA_HOME = { latitude: 27.187, longitude: 78.012 }; // MG Road
const RAJESH = { latitude: 27.1652, longitude: 78.0478 }; // Tajganj

describe('geo utils', () => {
  it('should measure great-circle distances (haversine)', () => {
    expect(distanceKm(AGRA_HOME, AGRA_HOME)).toBe(0);
    expect(distanceKm(AGRA_HOME, RAJESH)).toBeCloseTo(4.292, 2);
    expect(distanceKm(RAJESH, AGRA_HOME)).toBeCloseTo(distanceKm(AGRA_HOME, RAJESH), 10);
    // Delhi (Connaught Place) → Agra: ~178 km in a straight line.
    expect(distanceKm({ latitude: 28.6139, longitude: 77.209 }, { latitude: 27.1767, longitude: 78.0081 })).toBeCloseTo(178.06, 1);
  });

  it('should format distances for display', () => {
    expect(formatDistance(0.004)).toBe('10 m away');
    expect(formatDistance(0.846)).toBe('850 m away');
    expect(formatDistance(1)).toBe('1 km away');
    expect(formatDistance(2.04)).toBe('2 km away');
    expect(formatDistance(4.292)).toBe('4.3 km away');
    expect(formatDistance(12.6)).toBe('13 km away');
  });

  it('should only accept real coordinates', () => {
    expect(isValidPoint(AGRA_HOME)).toBe(true);
    expect(isValidPoint(null)).toBe(false);
    expect(isValidPoint({ latitude: 91, longitude: 0 })).toBe(false);
    expect(isValidPoint({ latitude: 0, longitude: -181 })).toBe(false);
    expect(isValidPoint({ latitude: Number.NaN, longitude: 0 })).toBe(false);
    expect(isValidPoint({ latitude: '27' as unknown as number, longitude: 78 })).toBe(false);
  });

  it('should work out a tailor’s distance and delivery area, or leave it unknown', () => {
    expect(tailorDistance({ coordinates: RAJESH, serviceRadiusKm: 8 }, AGRA_HOME)).toEqual({
      distanceKm: 4.29, distanceLabel: '4.3 km away', deliveryArea: 'inside',
    });
    expect(tailorDistance({ coordinates: RAJESH, serviceRadiusKm: 4 }, AGRA_HOME).deliveryArea).toBe('outside');
    expect(tailorDistance({ coordinates: RAJESH, serviceRadiusKm: null }, AGRA_HOME).deliveryArea).toBe('inside'); // no limit
    const unknown = { distanceKm: null, distanceLabel: '', deliveryArea: 'unknown' };
    expect(tailorDistance({ coordinates: null, serviceRadiusKm: 8 }, AGRA_HOME)).toEqual(unknown);
    expect(tailorDistance({ coordinates: RAJESH, serviceRadiusKm: 8 }, null)).toEqual(unknown);
    expect(tailorDistance({ coordinates: { latitude: 200, longitude: 0 }, serviceRadiusKm: 8 }, AGRA_HOME)).toEqual(unknown);
  });

  it('should sort nearest first and keep unknown distances last in their order', () => {
    const list = [
      { id: 'a', distanceKm: null },
      { id: 'b', distanceKm: 4.2 },
      { id: 'c', distanceKm: 1.5 },
      { id: 'd', distanceKm: null },
      { id: 'e', distanceKm: 1.5 },
    ];
    expect(sortByDistance(list).map((t) => t.id)).toEqual(['c', 'e', 'b', 'a', 'd']);
    expect(list[0].id).toBe('a'); // input untouched
  });
});
