import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  Icon,
  Row,
  Text,
  useTheme,
} from '@umami/react-zen';
import { useRouter } from 'next/navigation';
import { AppTooltip } from '@/components/common/AppTooltip';
import { useConfig, useLocale, useLoginQuery, useMessages, useMobile } from '@/components/hooks';
import { useLogout } from '@/components/hooks/useLogout';
import {
  BookText,
  ExternalLink,
  Globe,
  LifeBuoy,
  LockKeyhole,
  LogOut,
  Moon,
  Settings,
  Sun,
  SunMoon,
  UserCircle,
} from '@/components/icons';
import { DOCS_URL } from '@/lib/constants';
import { languages } from '@/lib/lang';
import { openNewTab } from '@/lib/open-new-tab';

export interface UserButtonProps {
  showText?: boolean;
  onClose?: () => void;
}

export function UserButton({ showText = true, onClose }: UserButtonProps) {
  const { user } = useLoginQuery();
  const { cloudMode } = useConfig();
  const { t, labels } = useMessages();
  const { locale, saveLocale } = useLocale();
  const { theme, setTheme } = useTheme();
  const { isMobile } = useMobile();
  const router = useRouter();
  const logout = useLogout();

  const getUrl = (url: string) => {
    return cloudMode ? `${process.env.cloudUrl}${url}` : url;
  };

  const handleNavigate = (url: string, target?: '_blank') => {
    onClose?.();

    if (target) {
      openNewTab(url);
    } else if (url.startsWith('http')) {
      window.location.href = url;
    } else {
      router.push(url);
    }
  };

  const handleSelectLocale = (key: string) => {
    saveLocale(key);
    onClose?.();
  };

  const handleSelectTheme = (key: 'light' | 'dark') => {
    setTheme(key);
    onClose?.();
  };

  const languageItems = Object.keys(languages).map(key => ({
    value: key,
    label: languages[key].label,
  }));

  const items = [
    cloudMode && {
      id: 'docs',
      label: t(labels.documentation),
      path: DOCS_URL,
      icon: <BookText />,
      target: '_blank' as const,
      external: true,
    },
    cloudMode && {
      id: 'support',
      label: t(labels.support),
      path: getUrl('/settings/support'),
      icon: <LifeBuoy />,
    },
    !cloudMode &&
      user.isAdmin && {
        id: 'admin',
        label: t(labels.admin),
        path: '/admin',
        icon: <LockKeyhole />,
      },
    {
      id: 'separator',
      separator: true,
    },
    {
      id: 'logout',
      label: t(labels.logout),
      path: getUrl('/logout'),
      icon: <LogOut />,
    },
  ].filter(Boolean);

  const trigger = (
    <Button
      data-test="button-profile"
      variant="ghost"
      className="border-0 hover:bg-transparent active:bg-transparent"
      aria-label={t(labels.profile)}
      style={{
        display: 'flex',
        padding: 0,
        width: '100%',
        flexGrow: 1,
        justifyContent: 'flex-start',
      }}
    >
      <Row
        alignItems="center"
        flexGrow={1}
        width="100%"
        hover={{ backgroundColor: 'muted' }}
        borderRadius
        minHeight="40px"
        style={{ textWrap: 'nowrap', overflow: 'hidden' }}
      >
        <Row alignItems="center" gap padding>
          <Icon>
            <UserCircle />
          </Icon>
          {showText && <Text>{user.username}</Text>}
        </Row>
      </Row>
    </Button>
  );

  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger render={trigger} />
      <DropdownMenuContent side="top" align="start" className="min-w-[200px]">
        <DropdownMenuItem onClick={() => handleNavigate(getUrl('/settings'))}>
          <Row alignItems="center" gap>
            <Icon>
              <Settings />
            </Icon>
            <Text>{t(labels.settings)}</Text>
          </Row>
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Row alignItems="center" gap>
              <Icon>
                <Globe />
              </Icon>
              <Text>{t(labels.language)}</Text>
            </Row>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent
            side={isMobile ? 'bottom' : 'right'}
            align={isMobile ? 'start' : 'end'}
            className="max-h-[300px] overflow-y-auto"
          >
            <DropdownMenuRadioGroup value={locale}>
              {languageItems.map(({ value, label }) => (
                <DropdownMenuRadioItem
                  key={value}
                  value={value}
                  onClick={() => handleSelectLocale(value)}
                >
                  <Text weight={value === locale ? 'bold' : undefined}>{label}</Text>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <Row alignItems="center" gap>
              <Icon>
                <SunMoon />
              </Icon>
              <Text>{t(labels.theme)}</Text>
            </Row>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent
            side={isMobile ? 'bottom' : 'right'}
            align={isMobile ? 'start' : 'end'}
          >
            <DropdownMenuRadioGroup value={theme}>
              <DropdownMenuRadioItem value="light" onClick={() => handleSelectTheme('light')}>
                <Icon>
                  <Sun />
                </Icon>
                <Text weight={theme === 'light' ? 'bold' : undefined}>Light</Text>
              </DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="dark" onClick={() => handleSelectTheme('dark')}>
                <Icon>
                  <Moon />
                </Icon>
                <Text weight={theme === 'dark' ? 'bold' : undefined}>Dark</Text>
              </DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        {items.map(({ id, path, label, icon, separator, target, external }: any) => {
          if (separator) {
            return <DropdownMenuSeparator key={id} />;
          }

          return (
            <DropdownMenuItem
              key={id}
              onClick={() =>
                id === 'logout' && !cloudMode ? logout() : handleNavigate(path, target)
              }
            >
              <Row alignItems="center" gap>
                <Icon>{icon}</Icon>
                <Text>{label}</Text>
                {external && (
                  <Icon color="muted" size="sm">
                    <ExternalLink />
                  </Icon>
                )}
              </Row>
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  if (showText) {
    return <div style={{ width: '100%' }}>{menu}</div>;
  }

  return (
    <AppTooltip delay={0} side="right" trigger={<div style={{ width: '100%' }}>{menu}</div>}>
      {user.username}
    </AppTooltip>
  );
}
