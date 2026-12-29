import { expect, test, vi } from 'vitest';
import { render, screen, waitFor } from '@/test/render';
import { LoginRecoveryCodesModal } from './LoginRecoveryCodesModal';

const mocks = vi.hoisted(() => ({ mutateAsync: vi.fn() }));

vi.mock('@/components/hooks', async () => ({
  useMessages: (await import('@/components/hooks/useMessages')).useMessages,
  useUpdateQuery: () => ({ mutateAsync: mocks.mutateAsync, error: null, isPending: false }),
}));

test('saved-copy confirmation opens directly without issuing or displaying codes', () => {
  mocks.mutateAsync.mockReset();
  render(<LoginRecoveryCodesModal initialAction="confirm" onClose={vi.fn()} />);

  expect(screen.getByLabelText('Code from your saved copy')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Generate codes' })).not.toBeInTheDocument();
  expect(mocks.mutateAsync).not.toHaveBeenCalled();
});

test('preparation alone does not confirm readiness; saved-copy proof is confirmed by the server', async () => {
  const recoveryCode = `UR-${'A'.repeat(64)}`;
  const onClose = vi.fn();
  const onRotated = vi.fn();
  mocks.mutateAsync
    .mockReset()
    .mockResolvedValueOnce({ recoveryCodes: [recoveryCode] })
    .mockResolvedValueOnce({ confirmed: true });
  const { user } = render(<LoginRecoveryCodesModal onClose={onClose} onRotated={onRotated} />);

  await user.click(screen.getByRole('button', { name: 'Generate codes' }));
  expect(mocks.mutateAsync).not.toHaveBeenCalled();

  await user.type(screen.getByLabelText('Current password'), 'synthetic-password');
  await user.click(screen.getByRole('button', { name: 'Generate codes' }));

  await waitFor(() =>
    expect(mocks.mutateAsync).toHaveBeenCalledWith({
      action: 'prepare',
      password: 'synthetic-password',
    }),
  );
  expect(onRotated).not.toHaveBeenCalled();
  expect(screen.getByText(recoveryCode)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Confirm codes' })).toBeDisabled();
  await user.click(screen.getByRole('checkbox', { name: 'I saved these codes' }));
  expect(onRotated).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText('Current password'), 'synthetic-password');
  await user.type(screen.getByLabelText('Code from your saved copy'), recoveryCode);
  await user.click(screen.getByRole('button', { name: 'Confirm codes' }));
  await waitFor(() =>
    expect(mocks.mutateAsync).toHaveBeenLastCalledWith({
      action: 'confirm',
      password: 'synthetic-password',
      recoveryCode,
      saved: true,
    }),
  );
  expect(onRotated).toHaveBeenCalledOnce();
  expect(onClose).toHaveBeenCalledOnce();
});

test('administrator issuance identifies the target and requires delivery acknowledgement', async () => {
  const recoveryCode = `UR-${'B'.repeat(64)}`;
  const onClose = vi.fn();
  mocks.mutateAsync.mockReset().mockResolvedValue({ recoveryCodes: [recoveryCode] });
  const { user } = render(
    <LoginRecoveryCodesModal
      target={{ id: '00000000-0000-4000-8000-000000000002', username: 'alice' }}
      onClose={onClose}
    />,
  );

  await user.type(screen.getByLabelText('Current password'), 'synthetic-admin-password');
  await user.click(screen.getByRole('button', { name: 'Generate codes' }));

  await waitFor(() =>
    expect(mocks.mutateAsync).toHaveBeenCalledWith({
      action: 'prepare',
      password: 'synthetic-admin-password',
      userId: '00000000-0000-4000-8000-000000000002',
    }),
  );
  expect(screen.getByText(/Give these to alice privately/)).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Confirm codes' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Close' })).toBeDisabled();
  await user.click(screen.getByRole('checkbox', { name: 'I delivered these codes' }));
  await user.click(screen.getByRole('button', { name: 'Close' }));
  expect(onClose).toHaveBeenCalledOnce();
});

test('an owner can confirm privately received codes without generating another batch', async () => {
  const recoveryCode = `UR-${'C'.repeat(64)}`;
  const onClose = vi.fn();
  mocks.mutateAsync.mockReset().mockResolvedValue({ confirmed: true });
  const { user } = render(
    <LoginRecoveryCodesModal
      initialAction="confirm"
      pendingExpiresAt={Date.now() + 900000}
      onClose={onClose}
    />,
  );
  expect(mocks.mutateAsync).not.toHaveBeenCalled();
  await user.type(screen.getByLabelText('Current password'), 'owner-password');
  await user.type(screen.getByLabelText('Code from your saved copy'), recoveryCode);
  await user.click(screen.getByRole('checkbox', { name: 'I saved these codes' }));
  await user.click(screen.getByRole('button', { name: 'Confirm codes' }));
  await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  expect(mocks.mutateAsync).toHaveBeenCalledExactlyOnceWith({
    action: 'confirm',
    password: 'owner-password',
    recoveryCode,
    saved: true,
  });
});

test('expired confirmation shows localized guidance instead of accepting another code', async () => {
  mocks.mutateAsync.mockReset();
  const messages = (await import('../../../public/intl/messages/es-ES.json')).default;
  render(
    <LoginRecoveryCodesModal
      initialAction="confirm"
      pendingExpiresAt={Date.now() - 1}
      onClose={vi.fn()}
    />,
    { locale: 'es-ES', messages },
  );
  expect(screen.getByText(/vuelve a abrir Seguridad/)).toBeVisible();
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(mocks.mutateAsync).not.toHaveBeenCalled();
});

test('failed confirmation retains the visible codes and never announces activation', async () => {
  const recoveryCode = `UR-${'D'.repeat(64)}`;
  const onClose = vi.fn();
  const onRotated = vi.fn();
  mocks.mutateAsync
    .mockReset()
    .mockResolvedValueOnce({ recoveryCodes: [recoveryCode] })
    .mockRejectedValueOnce(new Error('unavailable'));
  const { user } = render(<LoginRecoveryCodesModal onClose={onClose} onRotated={onRotated} />);
  await user.type(screen.getByLabelText('Current password'), 'owner-password');
  await user.click(screen.getByRole('button', { name: 'Generate codes' }));
  await screen.findByText(recoveryCode);
  await user.type(screen.getByLabelText('Current password'), 'owner-password');
  await user.type(screen.getByLabelText('Code from your saved copy'), recoveryCode);
  await user.click(screen.getByRole('checkbox', { name: 'I saved these codes' }));
  await user.click(screen.getByRole('button', { name: 'Confirm codes' }));
  await waitFor(() => expect(mocks.mutateAsync).toHaveBeenCalledTimes(2));
  expect(onClose).not.toHaveBeenCalled();
  expect(onRotated).not.toHaveBeenCalled();
  expect(screen.getByText(recoveryCode)).toBeVisible();
});
