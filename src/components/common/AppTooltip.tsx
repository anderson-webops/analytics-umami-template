import { Tooltip, TooltipContent, TooltipTrigger } from '@umami/react-zen';
import type { ComponentProps, ReactElement, ReactNode } from 'react';
import styles from './AppTooltip.module.css';

interface AppTooltipProps
  extends Pick<ComponentProps<typeof TooltipContent>, 'side' | 'sideOffset'> {
  className?: string;
  trigger: ReactElement;
  children: ReactNode;
  delay?: number;
  showArrow?: boolean;
}

export function AppTooltip({
  trigger,
  children,
  delay,
  side,
  sideOffset,
  showArrow,
  className,
}: AppTooltipProps) {
  return (
    <Tooltip>
      <TooltipTrigger delay={delay} render={trigger} />
      <TooltipContent
        className={[className, !showArrow && styles.noArrow].filter(Boolean).join(' ')}
        side={side}
        sideOffset={sideOffset}
      >
        {children}
      </TooltipContent>
    </Tooltip>
  );
}
