import { Icon, Row, Text } from '@umami/react-zen';
import { useEffect, useState } from 'react';
import { Empty } from '@/components/common/Empty';
import { useLinkQuery, useLinksQuery, useMessages } from '@/components/hooks';
import { Link } from '@/components/icons';
import { SearchableSelect, type SearchableSelectTriggerProps } from './SearchableSelect';

export function LinkSelect({
  linkId,
  teamId,
  onChange,
  isCollapsed,
  buttonProps,
  listProps,
  ...props
}: {
  linkId?: string;
  teamId?: string;
  isCollapsed?: boolean;
} & SearchableSelectTriggerProps) {
  const { t, labels, messages } = useMessages();
  const { data: link } = useLinkQuery(linkId);
  const [name, setName] = useState<string>(link?.name);
  const [search, setSearch] = useState('');
  const { data, isLoading } = useLinksQuery({ teamId }, { search, pageSize: 20 });
  const listItems: { id: string; name: string }[] = data?.data || [];

  useEffect(() => {
    setName(link?.name);
  }, [link?.name]);

  const handleChange = (id: string) => {
    setName(listItems.find(item => item.id === id)?.name);
    onChange?.(id);
  };

  const renderValue = () => {
    if (isCollapsed) {
      return '';
    }

    const value = name || props.placeholder || t(labels.link);

    return (
      <Row alignItems="center" gap>
        <Icon>
          <Link />
        </Icon>
        <Text truncate color={name ? undefined : 'muted'}>
          {value}
        </Text>
      </Row>
    );
  };

  return (
    <SearchableSelect
      aria-label={t(labels.selectLink)}
      {...props}
      value={linkId ?? null}
      isLoading={isLoading}
      search={search}
      onSearch={setSearch}
      onChange={handleChange}
      renderValue={renderValue}
      buttonProps={{
        ...buttonProps,
        style: {
          minHeight: 40,
          gap: 0,
          justifyContent: isCollapsed ? 'start' : undefined,
          ...buttonProps?.style,
        },
      }}
      listProps={{
        ...listProps,
        renderEmptyState:
          listProps?.renderEmptyState || (() => <Empty message={t(messages.noResultsFound)} />),
        style: {
          width: 280,
          ...listProps?.style,
        },
      }}
      options={listItems.map(({ id, name }) => ({ id, label: name }))}
    />
  );
}
