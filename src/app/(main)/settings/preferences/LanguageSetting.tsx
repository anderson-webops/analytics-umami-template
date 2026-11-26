import { Button, Row } from '@umami/react-zen';
import { useState } from 'react';
import { useLocale, useMessages } from '@/components/hooks';
import { SearchableSelect } from '@/components/input/SearchableSelect';
import { DEFAULT_LOCALE } from '@/lib/constants';
import { languages } from '@/lib/lang';

export function LanguageSetting() {
  const [search, setSearch] = useState('');
  const { t, labels } = useMessages();
  const { locale, saveLocale } = useLocale();
  const items = search
    ? Object.keys(languages).filter(n => {
        return (
          n.toLowerCase().includes(search.toLowerCase()) ||
          languages[n].label.toLowerCase().includes(search.toLowerCase())
        );
      })
    : Object.keys(languages);

  const handleReset = () => saveLocale(DEFAULT_LOCALE);

  return (
    <Row gap>
      <SearchableSelect
        aria-label={t(labels.language)}
        value={locale}
        onChange={saveLocale}
        search={search}
        onSearch={setSearch}
        renderValue={() => languages[locale]?.label ?? locale}
        buttonProps={{ style: { minWidth: '250px' } }}
        options={items.map(item => ({ id: item, label: languages[item].label }))}
      />
      <Button onClick={handleReset}>{t(labels.reset)}</Button>
    </Row>
  );
}
