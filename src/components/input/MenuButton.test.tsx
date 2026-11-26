import { Icon, Row, Text } from '@umami/react-zen';
import { expect, test, vi } from 'vitest';
import { Edit } from '@/components/icons';
import { render, screen } from '@/test/render';
import { MenuActionItem, MenuButton } from './MenuButton';

test('preserves child menu item actions while still notifying the parent handler', async () => {
  const onChildAction = vi.fn();
  const onMenuAction = vi.fn();
  const { user } = render(
    <MenuButton label="Actions" onAction={onMenuAction}>
      <MenuActionItem action="edit" onAction={onChildAction}>
        <Row alignItems="center" gap>
          <Icon>
            <Edit />
          </Icon>
          <Text>Edit</Text>
        </Row>
      </MenuActionItem>
    </MenuButton>,
  );

  const button = screen.getByRole('button');

  button.focus();
  await user.keyboard('{Enter}');
  await user.click(screen.getByRole('menuitem', { name: 'Edit' }));

  expect(onChildAction).toHaveBeenCalledWith('edit');
  expect(onMenuAction).toHaveBeenCalledWith('edit');
});
