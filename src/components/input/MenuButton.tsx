import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
} from '@umami/react-zen';
import { type ComponentProps, createContext, type ReactNode, useContext } from 'react';
import { Ellipsis } from '@/components/icons';

const MenuActionContext = createContext<((action: string) => void) | undefined>(undefined);

export function MenuButton({
  children,
  onAction,
  isDisabled,
  label,
}: {
  children: ReactNode;
  onAction?: (action: string) => void;
  isDisabled?: boolean;
  label: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" disabled={isDisabled} aria-label={label} />}
      >
        <Icon>
          <Ellipsis />
        </Icon>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="start" aria-label={label} style={{ minWidth: 140 }}>
        <MenuActionContext.Provider value={onAction}>{children}</MenuActionContext.Provider>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function MenuActionItem({
  action,
  onAction,
  onClick,
  ...props
}: Omit<ComponentProps<typeof DropdownMenuItem>, 'onAction'> & {
  action: string;
  onAction?: (action: string) => void;
}) {
  const onMenuAction = useContext(MenuActionContext);

  return (
    <DropdownMenuItem
      {...props}
      onClick={event => {
        onClick?.(event);
        if (!event.defaultPrevented) {
          onAction?.(action);
          onMenuAction?.(action);
        }
      }}
    />
  );
}
