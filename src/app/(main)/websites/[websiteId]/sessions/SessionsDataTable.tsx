import { Button } from '@umami/react-zen';
import { useState } from 'react';
import { DataGrid } from '@/components/common/DataGrid';
import { useNavigation, useWebsiteSessionsQuery } from '@/components/hooks';
import { SessionsLocationMap } from './SessionsLocationMap';
import { SessionsTable } from './SessionsTable';

export function SessionsDataTable({ websiteId }: { websiteId: string }) {
  const queryResult = useWebsiteSessionsQuery(websiteId);
  const { updateParams } = useNavigation();
  const [showMap, setShowMap] = useState(false);
  const rows = queryResult.data?.data;

  return (
    <DataGrid
      query={queryResult}
      allowPaging
      allowSearch
      renderActions={() =>
        rows?.length ? (
          <Button variant="ghost" aria-expanded={showMap} onClick={() => setShowMap(!showMap)}>
            {showMap ? 'Hide location map' : 'Show location map'}
          </Button>
        ) : null
      }
    >
      {({ data }) => (
        <SessionsTable
          data={data}
          websiteId={websiteId}
          locationMap={showMap ? <SessionsLocationMap rows={data} /> : undefined}
          getSessionHref={row => updateParams({ session: row.id })}
        />
      )}
    </DataGrid>
  );
}
