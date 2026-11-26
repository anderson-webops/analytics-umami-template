import {
  Button,
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
  cn,
  Loading,
} from '@umami/react-zen';
import type { ComponentProps, CSSProperties, ReactNode } from 'react';
import { useMessages } from '@/components/hooks';

export interface SearchableSelectTriggerProps
  extends Pick<ComponentProps<'button'>, 'onBlur' | 'ref'> {
  id?: string;
  name?: string;
  placeholder?: string;
  disabled?: boolean;
  onChange?: (value: string) => void;
  onValueChange?: (value: string) => void;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: ComponentProps<'button'>['aria-invalid'];
  buttonProps?: Omit<ComponentProps<typeof Button>, 'children' | 'render'>;
  listProps?: {
    renderEmptyState?: () => ReactNode;
    style?: CSSProperties;
  };
}

interface SearchableSelectProps extends SearchableSelectTriggerProps {
  value: string | null;
  renderValue?: () => ReactNode;
  options: ReadonlyArray<{ id: string; label: string }>;
  search: string;
  onSearch: (query: string) => void;
  isLoading?: boolean;
}

export function SearchableSelect({
  id,
  name,
  placeholder,
  disabled,
  onChange,
  onValueChange,
  onBlur,
  ref,
  buttonProps,
  listProps,
  'aria-label': ariaLabel,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
  value,
  renderValue,
  options,
  search,
  onSearch,
  isLoading,
}: SearchableSelectProps) {
  const { t, labels, messages } = useMessages();
  const optionLabels = new Map(options.map(option => [option.id, option.label]));
  const chosenLabel = value === null ? undefined : optionLabels.get(value);
  const { style: listStyle, renderEmptyState } = listProps ?? {};

  return (
    <Combobox<string>
      name={name}
      value={value}
      items={options.map(option => option.id)}
      itemToStringLabel={option => optionLabels.get(option) ?? option}
      filter={null}
      inputValue={search}
      disabled={disabled ?? buttonProps?.disabled}
      onInputValueChange={(query, details) => {
        if (details.reason === 'input-change' || details.reason === 'input-clear') onSearch(query);
      }}
      onOpenChange={open => {
        if (!open) onSearch('');
      }}
      onValueChange={next => {
        if (next !== null) {
          onValueChange?.(next);
          onChange?.(next);
        }
      }}
    >
      <ComboboxTrigger
        id={id}
        onBlur={onBlur}
        ref={ref}
        render={
          <Button
            type="button"
            variant="outline"
            aria-label={ariaLabel ?? chosenLabel ?? placeholder}
            aria-describedby={ariaDescribedBy}
            aria-invalid={ariaInvalid}
            {...buttonProps}
            className={cn('w-full justify-between', buttonProps?.className)}
          />
        }
      >
        {renderValue ? renderValue() : (chosenLabel ?? placeholder)}
      </ComboboxTrigger>
      <ComboboxContent align="start" style={{ width: listStyle?.width }}>
        <ComboboxInput
          aria-label={t(labels.search)}
          placeholder={t(labels.search)}
          showTrigger={false}
        />
        <ComboboxList
          aria-busy={isLoading}
          style={{
            maxHeight: 'min(480px, 60dvh)',
            overflowY: 'auto',
            ...listStyle,
            width: undefined,
          }}
        >
          <ComboboxCollection>
            {(option: string) => (
              <ComboboxItem key={option} value={option}>
                {optionLabels.get(option)}
              </ComboboxItem>
            )}
          </ComboboxCollection>
        </ComboboxList>
        <ComboboxEmpty>
          {isLoading ? <Loading /> : (renderEmptyState?.() ?? t(messages.noResultsFound))}
        </ComboboxEmpty>
      </ComboboxContent>
    </Combobox>
  );
}
