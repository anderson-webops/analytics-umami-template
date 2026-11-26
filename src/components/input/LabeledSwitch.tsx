import { Label, Switch } from '@umami/react-zen';
import { type ComponentProps, type ReactNode, useId } from 'react';

export function LabeledSwitch({
  id,
  children,
  ...props
}: Omit<ComponentProps<typeof Switch>, 'children'> & { children: ReactNode }) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const labelId = `${inputId}-switch-label`;

  return (
    <div className="flex items-center gap-3">
      <Switch {...props} id={inputId} aria-labelledby={labelId} />
      <Label id={labelId} htmlFor={inputId}>
        {children}
      </Label>
    </div>
  );
}
