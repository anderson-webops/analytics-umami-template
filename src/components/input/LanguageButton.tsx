import {
  Button,
  Icon,
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
  Text,
} from '@umami/react-zen';
import { Globe } from 'lucide-react';
import { useState } from 'react';
import { useLocale, useMessages } from '@/components/hooks';
import { languages } from '@/lib/lang';

export function LanguageButton() {
  const { locale, saveLocale } = useLocale();
  const { t, labels } = useMessages();
  const [open, setOpen] = useState(false);
  const items = Object.keys(languages).map(key => ({ ...languages[key], value: key }));

  function handleSelect(value: string) {
    saveLocale(value);
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant="ghost" aria-label={t(labels.language)} />}>
        <Icon color="primary">
          <Globe />
        </Icon>
      </PopoverTrigger>
      <PopoverContent side="bottom" align="end" className="w-[min(42rem,calc(100vw-2rem))]">
        <PopoverTitle className="sr-only">{t(labels.language)}</PopoverTitle>
        <div className="grid max-h-[60dvh] grid-cols-1 overflow-y-auto sm:grid-cols-3">
          {items.map(({ value, label }) => (
            <Button
              key={value}
              variant="ghost"
              aria-pressed={value === locale}
              onClick={() => handleSelect(value)}
            >
              <Text
                weight={value === locale ? 'bold' : 'medium'}
                color={value === locale ? undefined : 'muted'}
              >
                {label}
              </Text>
            </Button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
