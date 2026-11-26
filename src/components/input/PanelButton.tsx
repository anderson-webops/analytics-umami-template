import { Button, Icon } from '@umami/react-zen';
import type { ComponentProps } from 'react';
import { useGlobalState } from '@/components/hooks';
import { PanelLeft } from '@/components/icons';

export function PanelButton({ onClick, ...props }: ComponentProps<typeof Button>) {
  const [isCollapsed, setIsCollapsed] = useGlobalState('sidenav-collapsed', false);
  return (
    <Button
      variant="ghost"
      {...props}
      onClick={event => {
        onClick?.(event);
        if (!event.defaultPrevented) {
          setIsCollapsed(!isCollapsed);
        }
      }}
      style={{ padding: 0 }}
    >
      <Icon strokeColor="muted">
        <PanelLeft />
      </Icon>
    </Button>
  );
}
