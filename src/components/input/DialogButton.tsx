import { Button, Dialog, DialogContent, DialogTitle, DialogTrigger } from '@umami/react-zen';
import { type ComponentProps, type CSSProperties, type ReactNode, useState } from 'react';
import { IconLabel } from '@/components/common/IconLabel';
import { useMobile } from '@/components/hooks';

type ButtonProps = ComponentProps<typeof Button>;

export interface DialogButtonProps extends Omit<ButtonProps, 'children' | 'title' | 'variant'> {
  icon?: ReactNode;
  label?: ReactNode;
  title?: ReactNode;
  width?: string;
  height?: string;
  minWidth?: string;
  minHeight?: string;
  dialogClassName?: string;
  isOpen?: boolean;
  onOpenChange?: (isOpen: boolean) => void;
  variant?: ButtonProps['variant'] | 'primary' | 'quiet';
  children?: ReactNode | ((actions: { close: () => void }) => ReactNode);
}

export function DialogButton({
  icon,
  label,
  title,
  width,
  height,
  minWidth,
  minHeight,
  dialogClassName,
  isOpen,
  onOpenChange,
  children,
  variant,
  ...props
}: DialogButtonProps) {
  const { isMobile } = useMobile();
  const [opened, setOpened] = useState(false);
  const dialogOpen = isOpen ?? opened;
  const dialogTitle = title === undefined ? label : title;
  const buttonVariant = variant === 'primary' ? 'default' : variant === 'quiet' ? 'ghost' : variant;

  function updateOpen(open: boolean) {
    if (isOpen === undefined) {
      setOpened(open);
    }
    onOpenChange?.(open);
  }

  const style: CSSProperties = {
    width,
    height,
    minWidth,
    minHeight,
    maxWidth: 'calc(100vw - 2rem)',
    maxHeight: 'min(80dvh, calc(100dvh - 40px))',
    overflowY: 'auto',
    padding: '32px',
  };

  if (isMobile) {
    style.width = '100%';
    style.height = '100dvh';
    style.minWidth = undefined;
    style.minHeight = undefined;
    style.maxHeight = '100%';
    style.maxWidth = 'none';
    style.borderRadius = 0;
    style.overflowY = 'auto';
  }

  return (
    <Dialog open={dialogOpen} onOpenChange={updateOpen}>
      {isOpen === undefined && (
        <DialogTrigger render={<Button {...props} variant={buttonVariant} />}>
          {icon == null ? label : <IconLabel icon={icon} label={label} />}
        </DialogTrigger>
      )}
      <DialogContent
        aria-label={dialogTitle == null ? props['aria-label'] : undefined}
        className={dialogClassName}
        style={style}
      >
        {dialogTitle != null && <DialogTitle>{dialogTitle}</DialogTitle>}
        {dialogOpen &&
          (typeof children === 'function'
            ? children({ close: () => updateOpen(false) })
            : children)}
      </DialogContent>
    </Dialog>
  );
}
