import {
  Button,
  Icon,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SearchField,
} from '@umami/react-zen';
import { Children, createContext, type ReactNode, useContext, useRef } from 'react';
import { ChevronRight } from '@/components/icons';

const listStyle = {
  maxHeight: 'min(320px, calc(100dvh - 8rem))',
  overflowY: 'auto' as const,
};

const SelectionContext = createContext<{
  values: string[];
  onChange?: (values: string[]) => void;
}>({ values: [] });

interface MultiSelectProps {
  value?: string[];
  onChange?: (values: string[]) => void;
  searchValue?: string;
  onSearch?: (value: string) => void;
  placeholder?: string;
  allowSearch?: boolean;
  renderEmptyState?: () => ReactNode;
  renderValue?: (values: string[]) => ReactNode;
  children: ReactNode;
}

export function MultiSelectItem({ value, children }: { value: string; children: ReactNode }) {
  const { values, onChange } = useContext(SelectionContext);
  const checked = values.includes(value);

  return (
    <label className="flex cursor-pointer items-center gap-2 px-2 py-1.5">
      <input
        type="checkbox"
        checked={checked}
        onChange={event => {
          const nextChecked = event.currentTarget.checked;
          if (nextChecked === checked) return;
          onChange?.(nextChecked ? [...values, value] : values.filter(item => item !== value));
        }}
      />
      {children}
    </label>
  );
}

export function MultiSelect({
  value = [],
  onChange,
  searchValue,
  onSearch,
  placeholder = 'Select an item',
  allowSearch,
  renderEmptyState,
  renderValue,
  children,
}: MultiSelectProps) {
  const searchInput = useRef<HTMLInputElement>(null);
  const displayValue = renderValue
    ? renderValue(value)
    : value.length > 0
      ? value.join(', ')
      : null;

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant="outline"
            className="w-full justify-between"
            style={{ maxWidth: '100%', overflow: 'hidden' }}
          />
        }
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {displayValue ?? placeholder}
        </span>
        <Icon rotate={90} size="sm" aria-hidden="true">
          <ChevronRight />
        </Icon>
      </PopoverTrigger>
      <PopoverContent
        aria-label={placeholder}
        align="start"
        initialFocus={allowSearch ? searchInput : undefined}
        className="flex flex-col gap-2"
        style={{
          width: 'var(--anchor-width)',
          maxWidth: 'var(--available-width)',
        }}
      >
        {allowSearch && <SearchField ref={searchInput} value={searchValue} onSearch={onSearch} />}
        <div style={listStyle}>
          <SelectionContext.Provider value={{ values: value, onChange }}>
            {children}
          </SelectionContext.Provider>
          {Children.count(children) === 0 && renderEmptyState?.()}
        </div>
      </PopoverContent>
    </Popover>
  );
}
