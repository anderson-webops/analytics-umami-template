import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { type CityCenters, sessionLocationLabel, sessionLocationMarkers } from './sessionLocations';

const centers: CityCenters = JSON.parse(readFileSync('public/city-centers.json', 'utf8'));

test('renders available city, state and country without inventing missing detail', () => {
  expect(
    sessionLocationLabel({ city: 'Fort Worth', region: 'TX', country: 'US' }, 'United States'),
  ).toBe('Fort Worth, Texas, United States');
  expect(sessionLocationLabel({ region: 'CA-ON', country: 'CA' }, 'Canada')).toBe(
    'Ontario, Canada',
  );
  expect(sessionLocationLabel({ country: 'US' }, 'United States')).toBe('United States');
});

test('groups repeated city centers, distinguishes states and omits uncertain places', () => {
  const florida = { city: 'Forest City', region: 'US-FL', country: 'US' };
  const markers = sessionLocationMarkers(
    [
      florida,
      florida,
      { ...florida, region: 'NC' },
      { ...florida, region: 'US-XX' },
      { ...florida, region: null },
      { country: 'US' },
    ],
    centers,
  ).map(([, marker]) => marker);

  expect(markers).toMatchObject([
    { location: { region: 'US-FL' }, count: 2 },
    { location: { region: 'US-NC' }, count: 1 },
  ]);
  expect(markers[0].coordinates).not.toEqual(markers[1].coordinates);
});
