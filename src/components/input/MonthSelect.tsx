import {
  Row,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@umami/react-zen';
import { useLocale } from '@/components/hooks';
import { formatDate } from '@/lib/date';

export function MonthSelect({ date = new Date(), onChange }) {
  const { locale } = useLocale();
  const month = date.getMonth();
  const year = date.getFullYear();
  const currentYear = new Date().getFullYear();

  const months = Array.from({ length: 12 }, (_, value) => ({
    value,
    label: formatDate(new Date(year, value, 1), 'MMMM', locale),
  }));
  const years = Array.from({ length: 10 }, (_, offset) => ({
    value: currentYear - offset,
    label: String(currentYear - offset),
  }));

  const handleMonthChange = (month: number) => {
    const d = new Date(date);
    d.setMonth(month);
    onChange?.(d);
  };
  const handleYearChange = (year: number) => {
    const d = new Date(date);
    d.setFullYear(year);
    onChange?.(d);
  };

  return (
    <Row gap>
      <DatePartSelect value={month} items={months} onChange={handleMonthChange} />
      <DatePartSelect value={year} items={years} onChange={handleYearChange} />
    </Row>
  );
}

function DatePartSelect({
  value,
  items,
  onChange,
}: {
  value: number;
  items: { value: number; label: string }[];
  onChange: (value: number) => void;
}) {
  return (
    <Select<number>
      value={value}
      items={items}
      onValueChange={next => {
        if (next != null) onChange(next);
      }}
    >
      <SelectTrigger>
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
