import { Dialog, DialogContent } from '@umami/react-zen';
import type { CSSProperties, ReactNode } from 'react';

export function ReportDialog({
  open,
  ariaLabel,
  className,
  style,
  onClose,
  children,
}: {
  open: boolean;
  ariaLabel: string;
  className?: string;
  style?: CSSProperties;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={next => !next && onClose()}>
      <DialogContent
        aria-label={ariaLabel}
        className={className}
        style={{ maxWidth: 'calc(100vw - 2rem)', padding: 0, ...style }}
      >
        {open && children}
      </DialogContent>
    </Dialog>
  );
}
