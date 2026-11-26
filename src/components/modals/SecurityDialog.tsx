import { cn, Dialog, DialogContent, DialogTitle } from '@umami/react-zen';
import type { CSSProperties, ReactNode } from 'react';

export function SecurityDialog({
  title,
  className,
  style,
  onDismiss,
  children,
}: {
  title: ReactNode;
  className?: string;
  style?: CSSProperties;
  onDismiss?: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog open disablePointerDismissal={!onDismiss} onOpenChange={open => !open && onDismiss?.()}>
      <DialogContent
        className={cn('rr-block', className)}
        style={{ maxHeight: '95dvh', overflowY: 'auto', ...style }}
      >
        <DialogTitle>{title}</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}
