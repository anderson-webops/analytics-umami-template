import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  cn,
  Label,
} from '@umami/react-zen';
import { type AriaAttributes, type ComponentProps, type ReactNode, useId } from 'react';

export interface ComboBoxProps
  extends Omit<ComponentProps<typeof Combobox<string>>, 'children' | 'items'>,
    Pick<AriaAttributes, 'aria-label' | 'aria-labelledby' | 'aria-describedby' | 'aria-invalid'> {
  items: readonly string[];
  id?: string;
  className?: string;
  label?: string;
  placeholder?: string;
  isDisabled?: boolean;
  showClear?: boolean;
  onChange?: (value: string | null) => void;
  renderEmptyState?: () => ReactNode;
}

export function ComboBox({
  id,
  className,
  label,
  placeholder,
  disabled,
  isDisabled,
  showClear,
  onChange,
  onValueChange,
  renderEmptyState,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy,
  'aria-invalid': ariaInvalid,
  ...props
}: ComboBoxProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const inputDisabled = isDisabled ?? disabled;

  return (
    <Combobox<string>
      {...props}
      disabled={inputDisabled}
      onValueChange={(value, details) => {
        onValueChange?.(value, details);
        onChange?.(value);
      }}
    >
      <div className={cn('relative flex flex-col gap-2', className)}>
        {label && <Label htmlFor={inputId}>{label}</Label>}
        <ComboboxInput
          id={inputId}
          aria-label={ariaLabel}
          aria-labelledby={ariaLabelledBy}
          aria-describedby={ariaDescribedBy}
          aria-invalid={ariaInvalid}
          disabled={inputDisabled}
          placeholder={placeholder}
          showClear={showClear}
        />
        <ComboboxContent>
          <ComboboxList
            style={{ maxHeight: 'min(400px, calc(100dvh - 8rem), var(--available-height))' }}
          >
            <ComboboxCollection>
              {(item: string) => (
                <ComboboxItem key={item} value={item}>
                  {item}
                </ComboboxItem>
              )}
            </ComboboxCollection>
          </ComboboxList>
          <ComboboxEmpty>{renderEmptyState?.() ?? 'No items found.'}</ComboboxEmpty>
        </ComboboxContent>
      </div>
    </Combobox>
  );
}
