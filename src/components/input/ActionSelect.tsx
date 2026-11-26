import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@umami/react-zen';
import { useMessages } from '@/components/hooks';

export interface ActionSelectProps {
  value?: string;
  onChange?: (value: string) => void;
}

export function ActionSelect({ value = 'path', onChange }: ActionSelectProps) {
  const { t, labels } = useMessages();
  const items = [
    { value: 'path', label: t(labels.viewedPage) },
    { value: 'event', label: t(labels.triggeredEvent) },
  ];

  return (
    <Select<string>
      value={value}
      items={items}
      onValueChange={next => {
        if (next != null) onChange?.(next);
      }}
    >
      <SelectTrigger className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="start" alignItemWithTrigger={false}>
        {items.map(({ value, label }) => (
          <SelectItem key={value} value={value}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
