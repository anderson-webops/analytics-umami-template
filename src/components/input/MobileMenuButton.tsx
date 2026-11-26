import { Button, Icon, Sheet, SheetContent, SheetTrigger } from '@umami/react-zen';
import { type ComponentProps, type CSSProperties, type ReactNode, useState } from 'react';
import { Menu } from '@/components/icons';

export interface MobileMenuRenderProps {
  close: () => void;
}

export interface MobileMenuButtonProps
  extends Omit<ComponentProps<typeof SheetContent>, 'children' | 'side'> {
  children?: ReactNode | ((props: MobileMenuRenderProps) => ReactNode);
  isOpen?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  size?: CSSProperties['width'];
}

export function MobileMenuButton({
  children,
  isOpen: controlledOpen,
  defaultOpen = false,
  onOpenChange,
  size = '24rem',
  style,
  ...props
}: MobileMenuButtonProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isOpen = controlledOpen ?? uncontrolledOpen;
  const handleOpenChange = (open: boolean) => {
    if (controlledOpen === undefined) {
      setUncontrolledOpen(open);
    }
    onOpenChange?.(open);
  };

  return (
    <Sheet open={isOpen} onOpenChange={handleOpenChange}>
      <SheetTrigger render={<Button aria-label="Menu" />}>
        <Icon>
          <Menu />
        </Icon>
      </SheetTrigger>
      <SheetContent
        aria-label="Navigation"
        {...props}
        side="left"
        style={{ width: size, maxWidth: '100dvw', padding: '1.5rem', overflow: 'auto', ...style }}
      >
        {typeof children === 'function'
          ? children({ close: () => handleOpenChange(false) })
          : children}
      </SheetContent>
    </Sheet>
  );
}
