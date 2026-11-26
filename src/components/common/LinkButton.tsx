import { Button } from '@umami/react-zen';
import type { ComponentProps, ReactNode } from 'react';
import Link from '@/components/common/Link';
import { useLocale } from '@/components/hooks';

type ButtonProps = ComponentProps<typeof Button>;

export interface LinkButtonProps extends Omit<ButtonProps, 'variant'> {
  href: string;
  target?: string;
  scroll?: boolean;
  variant?: ButtonProps['variant'] | 'quiet';
  prefetch?: boolean;
  asAnchor?: boolean;
  children?: ReactNode;
}

export function LinkButton({
  href,
  variant,
  scroll = true,
  target,
  prefetch,
  children,
  asAnchor,
  ...props
}: LinkButtonProps) {
  const { dir } = useLocale();

  const linkElement = asAnchor ? (
    <a href={href} target={target} rel={target === '_blank' ? 'noreferrer noopener' : undefined}>
      {children}
    </a>
  ) : (
    <Link href={href} dir={dir} scroll={scroll} target={target} prefetch={prefetch}>
      {children}
    </Link>
  );

  return (
    <Button
      {...props}
      variant={variant === 'quiet' ? 'ghost' : variant}
      nativeButton={false}
      render={linkElement}
    />
  );
}
