import { Dialog, DialogContent, DialogTitle } from '@umami/react-zen';
import type { ReactNode } from 'react';

export function AdminConfirmationDialog({
  open,
  onOpenChange,
  title,
  children,
}: {
  open: boolean;
  onOpenChange?: (open: boolean) => void;
  title: ReactNode;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent style={{ width: 400, maxWidth: 'calc(100vw - 2rem)' }}>
        <DialogTitle>{title}</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}
