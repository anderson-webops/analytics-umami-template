import { Label } from '@umami/react-zen';
import { useId, useState } from 'react';
import { useMessages } from '@/components/hooks';
import { CURRENCIES } from '@/lib/constants';
import { SearchableSelect } from './SearchableSelect';

export function CurrencySelect({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t, labels } = useMessages();
  const [search, setSearch] = useState('');
  const fieldId = useId();
  const query = search.trim().toLowerCase();
  const selected = CURRENCIES.find(currency => currency.id === value);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <Label htmlFor={fieldId}>{t(labels.currency)}</Label>
      <SearchableSelect
        id={fieldId}
        value={value}
        onChange={onChange}
        search={search}
        onSearch={setSearch}
        renderValue={() => (selected ? currencyLabel(selected) : value)}
        options={CURRENCIES.filter(({ id, name }) =>
          `${id}${name}`.toLowerCase().includes(query),
        ).map(currency => ({ id: currency.id, label: currencyLabel(currency) }))}
      />
    </div>
  );
}

function currencyLabel({ id, name }: { id: string; name: string }) {
  return `${id} \u2014 ${name}`;
}
