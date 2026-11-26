import { Checkbox, Label } from '@umami/react-zen';
import { type ComponentProps, type ReactNode, useId } from 'react';

export function LabeledCheckbox({
  id,
  children,
  ...props
}: Omit<ComponentProps<typeof Checkbox>, 'children'> & { children: ReactNode }) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const labelId = `${inputId}-checkbox-label`;

  return (
    <span className="inline-flex items-center gap-2">
      <Checkbox {...props} id={inputId} aria-labelledby={labelId} />
      <Label id={labelId} htmlFor={inputId}>
        {children}
      </Label>
    </span>
  );
}
