import { DataColumn, DataTable, type DataTableProps } from '@umami/react-zen';
import type { ReactNode } from 'react';
import { Avatar } from '@/components/common/Avatar';
import { DateDistance } from '@/components/common/DateDistance';
import Link from '@/components/common/Link';
import { TypeIcon } from '@/components/common/TypeIcon';
import { useFormat, useMessages, useNavigation } from '@/components/hooks';
import { sessionLocationLabel } from './sessionLocations';

export function SessionsTable({
  websiteId,
  getSessionHref,
  showSessionLinks = true,
  locationMap,
  ...props
}: DataTableProps & {
  websiteId: string;
  getSessionHref?: (row: any) => string;
  showSessionLinks?: boolean;
  locationMap?: ReactNode;
}) {
  const { t, labels } = useMessages();
  const { formatValue } = useFormat();
  const {
    query: { trafficType },
  } = useNavigation();
  const showTraffic = !!trafficType;

  return (
    <>
      {locationMap}
      <DataTable {...props}>
        <DataColumn id="id" label={t(labels.session)} width="100px">
          {(row: any) =>
            showSessionLinks ? (
              <Link
                href={
                  getSessionHref ? getSessionHref(row) : `/websites/${websiteId}/sessions/${row.id}`
                }
                scroll={getSessionHref ? false : undefined}
              >
                <Avatar seed={row.id} size={32} />
              </Link>
            ) : (
              <Avatar seed={row.id} size={32} />
            )
          }
        </DataColumn>
        <DataColumn id="visits" label={t(labels.visits)} width="80px" />
        <DataColumn id="views" label={t(labels.views)} width="80px" />
        <DataColumn id="events" label={t(labels.events)} width="80px" />
        {showTraffic && (
          <DataColumn id="traffic" label={t(labels.traffic)} width="180px">
            {(row: any) =>
              row.isBot
                ? row.botName || row.botCategory || t(labels.botTraffic)
                : t(labels.humanTraffic)
            }
          </DataColumn>
        )}
        <DataColumn id="location" label={t(labels.location)} width="200px">
          {(row: any) => (
            <TypeIcon type="country" value={row.country}>
              {sessionLocationLabel(row, formatValue(row.country, 'country'))}
            </TypeIcon>
          )}
        </DataColumn>
        <DataColumn id="browser" label={t(labels.browser)} width="140px">
          {(row: any) => (
            <TypeIcon type="browser" value={row.browser}>
              {formatValue(row.browser, 'browser')}
            </TypeIcon>
          )}
        </DataColumn>
        <DataColumn id="os" label={t(labels.os)} width="140px">
          {(row: any) => (
            <TypeIcon type="os" value={row.os}>
              {formatValue(row.os, 'os')}
            </TypeIcon>
          )}
        </DataColumn>
        <DataColumn id="device" label={t(labels.device)} width="140px">
          {(row: any) => (
            <TypeIcon type="device" value={row.device}>
              {formatValue(row.device, 'device')}
            </TypeIcon>
          )}
        </DataColumn>
        <DataColumn id="lastAt" label={t(labels.lastSeen)} width="140px">
          {(row: any) => <DateDistance date={new Date(row.createdAt)} />}
        </DataColumn>
      </DataTable>
    </>
  );
}
