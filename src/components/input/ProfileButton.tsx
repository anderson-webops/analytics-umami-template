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
  Row,
  Text,
} from '@umami/react-zen';
import { Fragment } from 'react';
import { useLoginQuery, useMessages, useNavigation } from '@/components/hooks';
import { useLogout } from '@/components/hooks/useLogout';
import { LockKeyhole, LogOut, UserCircle } from '@/components/icons';

export function ProfileButton() {
  const { t, labels } = useMessages();
  const { user } = useLoginQuery();
  const { renderUrl, router } = useNavigation();
  const logout = useLogout();

  const items = [
    {
      id: 'settings',
      label: t(labels.profile),
      path: renderUrl('/settings/profile'),
      icon: <UserCircle />,
    },
    user.isAdmin &&
      !process.env.cloudMode && {
        id: 'admin',
        label: t(labels.admin),
        path: '/admin',
        icon: <LockKeyhole />,
      },
    {
      id: 'logout',
      label: t(labels.logout),
      path: '/logout',
      icon: <LogOut />,
      separator: true,
    },
  ].filter(n => n);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button aria-label={t(labels.profile)} data-test="button-profile" variant="ghost" />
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
          {items.map(({ id, path, label, icon, separator }) => (
            <Fragment key={id}>
              {separator && <DropdownMenuSeparator />}
              <DropdownMenuItem
                onClick={() =>
                  id === 'logout' && !process.env.cloudMode ? logout() : router.push(path)
                }
              >
                <Row alignItems="center" gap>
                  <Icon>{icon}</Icon>
                  <Text>{label}</Text>
                </Row>
              </DropdownMenuItem>
            </Fragment>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
