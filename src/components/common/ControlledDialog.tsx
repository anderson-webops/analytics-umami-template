'use client';
import { Dialog, DialogContent, DialogTitle } from '@umami/react-zen';
import type { CSSProperties, ReactNode } from 'react';

export function ControlledDialog({
  open,
  onOpenChange,
  title,
  style,
  fullscreen,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  style?: CSSProperties;
  fullscreen?: boolean;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        style={{
          maxWidth: 'calc(100vw - 2rem)',
          maxHeight: 'calc(100dvh - 40px)',
          overflowY: 'auto',
          ...style,
          ...(fullscreen && {
            width: '100%',
            height: '100dvh',
            maxWidth: 'none',
            maxHeight: '100dvh',
            borderRadius: 0,
          }),
        }}
      >
        <DialogTitle>{title}</DialogTitle>
        {open && children}
      </DialogContent>
    </Dialog>
  );
}
