import { Button, Row } from '@umami/react-zen';
import { useState } from 'react';
import { useMessages, useTimezone } from '@/components/hooks';
import { SearchableSelect } from '@/components/input/SearchableSelect';
import { getTimezone } from '@/lib/date';

const timezones = Intl.supportedValuesOf('timeZone');

export function TimezoneSetting() {
  const [search, setSearch] = useState('');
  const { t, labels } = useMessages();
  const { timezone, saveTimezone } = useTimezone();
  const items = search
    ? timezones.filter(n => n.toLowerCase().includes(search.toLowerCase()))
    : timezones;

  const handleReset = () => saveTimezone(getTimezone());

  return (
    <Row gap>
      <SearchableSelect
        aria-label={t(labels.timezone)}
        value={timezone}
        onChange={saveTimezone}
        search={search}
        onSearch={setSearch}
        renderValue={() => timezone}
        buttonProps={{ style: { minWidth: '250px' } }}
        options={items.map(item => ({ id: item, label: item }))}
      />
      <Button onClick={handleReset}>{t(labels.reset)}</Button>
    </Row>
  );
}
