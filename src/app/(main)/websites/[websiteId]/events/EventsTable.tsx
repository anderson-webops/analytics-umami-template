import {
  Button,
  DataColumn,
  DataTable,
  type DataTableProps,
  Icon,
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
  Row,
  Text,
} from '@umami/react-zen';
import { Avatar } from '@/components/common/Avatar';
import { Badge } from '@/components/common/Badge';
import { DateDistance } from '@/components/common/DateDistance';
import { IconLabel } from '@/components/common/IconLabel';
import Link from '@/components/common/Link';
import { TypeIcon } from '@/components/common/TypeIcon';
import { useFormat, useMessages, useNavigation, useShare } from '@/components/hooks';
import { Eye, FileText } from '@/components/icons';
import { EventData } from '@/components/metrics/EventData';
import { Lightning } from '@/components/svg';
import { COLLECTION_TRUST_TIER } from '@/lib/constants';
import { canViewShareSection } from '@/lib/share';

export function EventsTable(props: DataTableProps) {
  const { t, labels } = useMessages();
  const { updateParams } = useNavigation();
  const { formatValue } = useFormat();
  const share = useShare();
  const showSessionLinks = canViewShareSection(share?.parameters, 'sessions');

  const renderLink = (label: string, hostname: string) => {
    return (
      <a
        href={`//${hostname}${label}`}
        style={{ fontWeight: 'bold' }}
        target="_blank"
        rel="noreferrer noopener"
      >
        {label}
      </a>
    );
  };

  return (
    <DataTable {...props}>
      <DataColumn id="event" label={t(labels.event)} width="2fr">
        {(row: any) => {
          return (
            <Row alignItems="center" gap="2" wrap="nowrap" style={{ minWidth: 0 }}>
              <Row style={{ flexShrink: 0 }}>
                <IconLabel
                  icon={row.eventName ? <Lightning /> : <Eye />}
                  label={t(row.eventName ? labels.triggeredEvent : labels.viewedPage)}
                  labelProps={{ wrap: 'nowrap' }}
                />
              </Row>
              <Row alignItems="center" gap wrap="nowrap" style={{ minWidth: 0 }}>
                <Text
                  weight="bold"
                  style={{ maxWidth: '300px' }}
                  title={row.eventName || row.urlPath}
                  truncate
                >
                  {row.eventName || renderLink(row.urlPath, row.hostname)}
                </Text>
                {row.hasData > 0 && <PropertiesButton websiteId={row.websiteId} eventId={row.id} />}
                {row.eventName && (
                  <Badge
                    variant={
                      row.trustTier === COLLECTION_TRUST_TIER.backendAuthorized ? 'good' : 'warning'
                    }
                    dot={false}
                  >
                    {row.trustTier === COLLECTION_TRUST_TIER.backendAuthorized
                      ? 'Website backend authorized'
                      : 'Unverified'}
                  </Badge>
                )}
              </Row>
            </Row>
          );
        }}
      </DataColumn>
      <DataColumn id="session" label={t(labels.session)} width="80px">
        {(row: any) => {
          return showSessionLinks ? (
            <Link href={updateParams({ session: row.sessionId })}>
              <Avatar seed={row.sessionId} size={32} />
            </Link>
          ) : (
            <Avatar seed={row.sessionId} size={32} />
          );
        }}
      </DataColumn>
      <DataColumn id="location" label={t(labels.location)}>
        {(row: any) => (
          <TypeIcon type="country" value={row.country}>
            {row.city ? `${row.city}, ` : ''} {formatValue(row.country, 'country')}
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
      <DataColumn id="device" label={t(labels.device)} width="140px">
        {(row: any) => (
          <TypeIcon type="device" value={row.device}>
            {formatValue(row.device, 'device')}
          </TypeIcon>
        )}
      </DataColumn>
      <DataColumn id="created" width="140px" label={t(labels.created)}>
        {(row: any) => <DateDistance date={new Date(row.createdAt)} />}
      </DataColumn>
    </DataTable>
  );
}

const PropertiesButton = props => {
  const { t, labels } = useMessages();

  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" aria-label={t(labels.properties)} />}>
        <Row alignItems="center" gap>
          <Icon>
            <FileText />
          </Icon>
        </Row>
      </PopoverTrigger>
      <PopoverContent side="right" sideOffset={8} className="w-fit max-w-[calc(100vw-2rem)]">
        <PopoverTitle className="sr-only">{t(labels.properties)}</PopoverTitle>
        <EventData {...props} />
      </PopoverContent>
    </Popover>
  );
};
