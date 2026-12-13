/**
 * DEVELOPMENT SEED ONLY.
 * The launch city is still an open decision (PRD §14, question 1). Pune is a
 * stand-in so the app has real-looking data. Centroids are approximate and
 * boundaries are circles around them, not real locality polygons: replace both
 * with surveyed boundaries for the actual launch city.
 */
export interface SeedLocality {
  slug: string;
  name: string;
  lat: number;
  lng: number;
  /** Radius of the approximate circular boundary, in metres. */
  radiusM: number;
}

export const DEV_CITY = {
  slug: 'pune',
  name: 'Pune',
  state: 'Maharashtra',
  lat: 18.5204,
  lng: 73.8567,
};

export const DEV_LOCALITIES: SeedLocality[] = [
  { slug: 'aundh', name: 'Aundh', lat: 18.558, lng: 73.8075, radiusM: 1200 },
  { slug: 'baner', name: 'Baner', lat: 18.559, lng: 73.7868, radiusM: 1200 },
  { slug: 'hadapsar', name: 'Hadapsar', lat: 18.5089, lng: 73.926, radiusM: 2000 },
  { slug: 'hinjewadi', name: 'Hinjewadi', lat: 18.5913, lng: 73.7389, radiusM: 2000 },
  { slug: 'kharadi', name: 'Kharadi', lat: 18.5515, lng: 73.9348, radiusM: 1500 },
  { slug: 'koregaon-park', name: 'Koregaon Park', lat: 18.5362, lng: 73.894, radiusM: 1200 },
  { slug: 'kothrud', name: 'Kothrud', lat: 18.5074, lng: 73.8077, radiusM: 1800 },
  { slug: 'shivajinagar', name: 'Shivajinagar', lat: 18.5308, lng: 73.8475, radiusM: 1200 },
  { slug: 'viman-nagar', name: 'Viman Nagar', lat: 18.5679, lng: 73.9143, radiusM: 1300 },
  { slug: 'wakad', name: 'Wakad', lat: 18.5987, lng: 73.7688, radiusM: 1500 },
];
