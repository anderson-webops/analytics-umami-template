import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Icon,
} from '@umami/react-zen';
import { useConfig, useLoginQuery, useMessages, useNavigation } from '@/components/hooks';
import { useLogout } from '@/components/hooks/useLogout';
import {
  BookText,
  ExternalLink,
  LifeBuoy,
  LockKeyhole,
  LogOut,
  Settings,
  UserCircle,
} from '@/components/icons';
import { DOCS_URL } from '@/lib/constants';
import { openNewTab } from '@/lib/open-new-tab';

export function SettingsButton() {
  const { t, labels } = useMessages();
  const { user } = useLoginQuery();
  const { router } = useNavigation();
  const { cloudMode } = useConfig();
  const logout = useLogout();

  const handleAction = (url: string) => {
    if (url === '/logout' && !cloudMode) {
      logout();
    } else if (cloudMode) {
      if (url === '/docs') {
        openNewTab(DOCS_URL);
      } else {
        window.location.href = url;
      }
    } else {
      router.push(url);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button aria-label={t(labels.settings)} data-test="button-profile" variant="ghost" />
        }
      >
        <Icon>
          <UserCircle />
        </Icon>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="bottom" align="end">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{user.username}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => handleAction('/settings')}>
            <Settings />
            {t(labels.settings)}
          </DropdownMenuItem>
          {!cloudMode && user.isAdmin && (
            <DropdownMenuItem onClick={() => handleAction('/admin')}>
              <LockKeyhole />
              {t(labels.admin)}
            </DropdownMenuItem>
          )}
          {cloudMode && (
            <>
              <DropdownMenuItem onClick={() => handleAction('/docs')}>
                <BookText />
                {t(labels.documentation)}
                <Icon color="muted">
                  <ExternalLink />
                </Icon>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleAction('/settings/support')}>
                <LifeBuoy />
                {t(labels.support)}
              </DropdownMenuItem>
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => handleAction('/logout')}>
            <LogOut />
            {t(labels.logout)}
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
