import { expect, test, vi } from 'vitest';
import { render, screen, waitFor, within } from '@/test/render';
import { UserDeleteForm } from './UserDeleteForm';

const mocks = vi.hoisted(() => ({
  deleteUser: vi.fn(),
  reset: vi.fn(),
  touch: vi.fn(),
}));

vi.mock('@/components/hooks', () => ({
  useDeleteQuery: () => ({ mutateAsync: mocks.deleteUser, reset: mocks.reset }),
  useModified: () => ({ touch: mocks.touch }),
  useMessages: () => ({
    labels: { deleteUser: 'Delete user', cancel: 'Cancel', delete: 'Delete' },
    messages: { confirmDelete: 'Confirm delete' },
    t: (text: string, values?: { target: string }) => (values ? `${text} ${values.target}` : text),
  }),
}));

test('requires confirmation and keeps the dialog open when deletion fails', async () => {
  mocks.deleteUser.mockRejectedValueOnce(new Error('Retry')).mockResolvedValueOnce(undefined);
  const onSave = vi.fn();
  const { user } = render(
    <UserDeleteForm
      userId="user-1"
      username="example"
      onSave={onSave}
      trigger={<button type="button">Open deletion</button>}
    />,
  );

  const open = () => user.click(screen.getByRole('button', { name: 'Open deletion' }));
  await open();
  let dialog = within(screen.getByRole('alertdialog', { name: 'Delete user' }));
  expect(dialog.getByText('Confirm delete example')).toBeInTheDocument();
  await user.click(dialog.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  expect(mocks.deleteUser).not.toHaveBeenCalled();

  await open();
  dialog = within(screen.getByRole('alertdialog', { name: 'Delete user' }));
  await user.click(dialog.getByRole('button', { name: 'Delete' }));
  expect(mocks.deleteUser).toHaveBeenCalledTimes(1);
  expect(onSave).not.toHaveBeenCalled();
  expect(screen.getByRole('alertdialog')).toBeInTheDocument();

  await user.click(dialog.getByRole('button', { name: 'Delete' }));
  await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
  expect(mocks.deleteUser).toHaveBeenCalledTimes(2);
  expect(onSave).toHaveBeenCalledOnce();
  expect(mocks.touch).toHaveBeenCalledWith('users:user-1');
});
