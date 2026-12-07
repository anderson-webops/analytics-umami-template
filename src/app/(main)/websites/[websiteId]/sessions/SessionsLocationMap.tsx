import { useQuery } from '@tanstack/react-query';
import { useTheme } from '@umami/react-zen';
import { ComposableMap, Geographies, Geography, Marker, ZoomableGroup } from 'react-simple-maps';
import { useFormat } from '@/components/hooks';
import { getThemeColors } from '@/lib/colors';
import { MAP_FILE } from '@/lib/constants';
import type { WebsiteSession } from '@/lib/types';
import { type CityCenters, sessionLocationLabel, sessionLocationMarkers } from './sessionLocations';

const cityCentersUrl = `${process.env.basePath || ''}/city-centers.json`;

async function loadCityCenters({ signal }: { signal: AbortSignal }): Promise<CityCenters> {
  const response = await fetch(cityCentersUrl, { signal });
  if (!response.ok) throw new Error('City centers unavailable');
  return response.json();
}

export function SessionsLocationMap({ rows }: { rows: WebsiteSession[] }) {
  const { theme } = useTheme();
  const { colors } = getThemeColors(theme);
  const { formatValue } = useFormat();
  const { data, isPending, isError } = useQuery({
    queryKey: ['session-city-centers', cityCentersUrl],
    queryFn: loadCityCenters,
    staleTime: Infinity,
    retry: false,
  });

  if (isPending) return <p role="status">Loading map…</p>;
  if (isError) return <p role="status">City map unavailable.</p>;
  const markers = sessionLocationMarkers(rows, data);
  if (!markers.length) return <p>No mappable cities on this page.</p>;

  const longitudes = markers.map(([, { coordinates }]) => coordinates[0]);
  const latitudes = markers.map(([, { coordinates }]) => coordinates[1]);
  const west = Math.min(...longitudes);
  const east = Math.max(...longitudes);
  const south = Math.min(...latitudes);
  const north = Math.max(...latitudes);
  const span = Math.max(east - west, 2 * (north - south));
  const center: [number, number] = span < 150 ? [(west + east) / 2, (south + north) / 2] : [0, 35];
  const zoom = span < 150 ? Math.max(0.8, Math.min(8, 125 / Math.max(span, 1))) : 0.8;
  const mapped = markers.reduce((total, [, { count }]) => total + count, 0);

  return (
    <figure className="my-4">
      <figcaption className="text-sm">
        Approximate city centers on this page · {mapped} of {rows.length} sessions mapped ·{' '}
        <a href="https://www.geonames.org/" className="underline">
          GeoNames
        </a>
      </figcaption>
      <ComposableMap
        role="img"
        aria-label="Approximate session locations by city"
        projection="geoMercator"
        height={400}
        className="block w-full"
      >
        <ZoomableGroup center={center} zoom={zoom} minZoom={0.7}>
          <Geographies geography={`${process.env.basePath || ''}${MAP_FILE}`}>
            {({ geographies }) =>
              geographies.map(geo => (
                <Geography
                  key={geo.rsmKey}
                  geography={geo}
                  fill={colors.map.fillColor}
                  stroke={colors.map.strokeColor}
                  tabIndex={-1}
                />
              ))
            }
          </Geographies>
          {markers.map(([key, { coordinates, location, count }]) => (
            <Marker key={key} coordinates={coordinates}>
              <circle
                r={Math.min(12, 4 + Math.sqrt(count)) / zoom}
                fill={colors.map.baseColor}
                stroke={theme === 'light' ? '#111827' : '#fff'}
                vectorEffect="non-scaling-stroke"
              >
                <title>
                  {sessionLocationLabel(location, formatValue(location.country || '', 'country'))} ·{' '}
                  {count}
                </title>
              </circle>
            </Marker>
          ))}
        </ZoomableGroup>
      </ComposableMap>
    </figure>
  );
}
