import {
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@umami/react-zen';
import { type ComponentProps, type CSSProperties, Fragment, type ReactNode, useId } from 'react';

type TriggerProps = ComponentProps<typeof SelectTrigger>;

interface SelectFieldProps<Value extends string | number>
  extends Pick<
    TriggerProps,
    'id' | 'aria-describedby' | 'aria-invalid' | 'aria-label' | 'onBlur' | 'ref'
  > {
  label?: string;
  placeholder?: string;
  style?: CSSProperties;
  className?: string;
  popupProps?: Pick<ComponentProps<typeof SelectContent>, 'side' | 'align' | 'style'>;
  value?: Value | null;
  name?: string;
  disabled?: boolean;
  'data-test'?: string;
  options: ReadonlyArray<{
    value: Value;
    label: ReactNode;
    testId?: string;
    disabled?: boolean;
    divider?: boolean;
  }>;
  renderValue?: () => ReactNode;
  onChange?: (value: Value) => void;
  onValueChange?: (value: Value) => void;
}

export function SelectField<Value extends string | number>({
  label,
  placeholder,
  style,
  className,
  popupProps,
  id,
  name,
  disabled,
  value,
  options,
  renderValue,
  onChange,
  onValueChange,
  ...triggerProps
}: SelectFieldProps<Value>) {
  const generatedId = useId();
  const triggerId = id ?? generatedId;

  return (
    <div className={`flex min-w-0 flex-col gap-2 ${className ?? ''}`} style={style}>
      {label && <Label htmlFor={triggerId}>{label}</Label>}
      <Select<Value>
        value={value ?? null}
        items={options}
        name={name}
        disabled={disabled}
        onValueChange={next => {
          if (next !== null) {
            onValueChange?.(next);
            onChange?.(next);
          }
        }}
      >
        <SelectTrigger {...triggerProps} id={triggerId} className="w-full">
          <SelectValue placeholder={placeholder}>{renderValue}</SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false} {...popupProps}>
          {options.map(option => (
            <Fragment key={option.value}>
              {option.divider && <SelectSeparator />}
              <SelectItem value={option.value} disabled={option.disabled} data-test={option.testId}>
                {option.label}
              </SelectItem>
            </Fragment>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
