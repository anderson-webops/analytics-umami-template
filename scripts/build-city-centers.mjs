import { readFileSync, writeFileSync } from 'node:fs';

const [cityFile, regionFile] = process.argv.slice(2);
const subdivisions = JSON.parse(
  readFileSync(new URL('../public/iso-3166-2.json', import.meta.url)),
);
const normalize = name => name.normalize('NFKD').replace(/\p{M}/gu, '').trim().toLowerCase();
const regionByName = new Map();

for (const [code, name] of Object.entries(subdivisions)) {
  const key = `${code.slice(0, 2)}:${normalize(name)}`;
  regionByName.set(key, regionByName.has(key) ? '' : code);
}

const regions = new Map();
for (const line of readFileSync(regionFile, 'utf8').split('\n')) {
  const [code, name, asciiName] = line.split('\t');
  if (!name) continue;
  const country = code.slice(0, 2);
  const isoCode = code.replace('.', '-');
  regions.set(
    code,
    (country === 'US' && subdivisions[isoCode] ? isoCode : '') ||
      regionByName.get(`${country}:${normalize(name)}`) ||
      regionByName.get(`${country}:${normalize(asciiName)}`) ||
      '',
  );
}

const cities = {};
for (const line of readFileSync(cityFile, 'utf8').split('\n')) {
  const [, name, , , lat, lon, , , country, , region] = line.split('\t');
  if (!name || !/^[A-Z]{2}$/.test(country)) continue;
  const longitude = Number(Number(lon).toFixed(2));
  const latitude = Number(Number(lat).toFixed(2));
  if (!(Math.abs(longitude) <= 180 && Math.abs(latitude) <= 90)) continue;
  cities[country] ??= [];
  cities[country].push([
    normalize(name),
    regions.get(`${country}.${region}`) || '',
    longitude,
    latitude,
  ]);
}

writeFileSync(
  new URL('../public/city-centers.json', import.meta.url),
  `${JSON.stringify(cities)}\n`,
);
