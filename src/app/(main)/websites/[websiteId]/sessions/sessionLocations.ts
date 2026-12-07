import regions from '@/../public/iso-3166-2.json';

type Location = {
  city?: string | null;
  region?: string | null;
  country?: string | null;
};

export type CityCenters = Record<string, [string, string, number, number][]>;

export function regionCode({ country, region }: Location) {
  if (!region) return '';
  return region.includes('-') || !country ? region : `${country}-${region}`;
}

export function sessionLocationLabel(location: Location, countryName: string) {
  const code = regionCode(location);
  const region = Object.hasOwn(regions, code) ? regions[code as keyof typeof regions] : code;
  return [location.city, region, countryName].filter(Boolean).join(', ');
}

export function sessionLocationMarkers(rows: Location[], centers: CityCenters) {
  const markers = new Map<
    string,
    { coordinates: [number, number]; location: Location; count: number }
  >();

  for (const location of rows) {
    const { city, country } = location;
    if (!city || !country || !Object.hasOwn(centers, country)) continue;

    const normalizedCity = city.normalize('NFKD').replace(/\p{M}/gu, '').trim().toLowerCase();
    const region = regionCode(location);
    const matches = centers[country].filter(
      ([name, code]) => name === normalizedCity && (!region || region === code),
    );
    if (matches.length !== 1) continue;

    const [, code, longitude, latitude] = matches[0];
    const key = JSON.stringify([country, code, normalizedCity]);
    const marker = markers.get(key);
    if (marker) {
      marker.count++;
    } else {
      markers.set(key, {
        coordinates: [longitude, latitude],
        location: { city, country, region: code },
        count: 1,
      });
    }
  }

  return [...markers.entries()];
}
