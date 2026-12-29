import { beforeEach, expect, test, vi } from 'vitest';
import { render, screen } from '@/test/render';
import { UserSecurityPage } from './UserSecurityPage';

const mockUseConfig = vi.fn();
const mockUseTwoFactorStatusQuery = vi.fn();
const mockUseQuery = vi.fn();
const mockGet = vi.fn();

vi.mock('@/components/hooks', async () => {
  return {
    useConfig: () => mockUseConfig(),
    useApi: () => ({ get: mockGet, useQuery: mockUseQuery }),
    useMessages: (await import('@/components/hooks/useMessages')).useMessages,
    useTwoFactorStatusQuery: () => mockUseTwoFactorStatusQuery(),
  };
});

vi.mock('./PasswordChangeButton', () => ({
  PasswordChangeButton: () => <button data-test="password-change-button">Change password</button>,
}));

beforeEach(() => {
  mockGet.mockReset().mockResolvedValue({ remaining: 8 });
  mockUseQuery.mockReset().mockReturnValue({
    data: { remaining: 8, confirmed: true, canConfirm: false, pendingExpiresAt: null },
  });
});

test('renders password change panel and 2fa panel when cloudMode is disabled', () => {
  mockUseConfig.mockReturnValue({ cloudMode: false });
  mockUseTwoFactorStatusQuery.mockReturnValue({
    data: { isEnabled: false, isRequired: false, isConfigured: true },
    isLoading: false,
  });

  render(<UserSecurityPage />);

  expect(screen.getByText('Security')).toBeInTheDocument();
  expect(screen.getByText('Password')).toBeInTheDocument();
  expect(screen.getByTestId('password-change-button')).toBeInTheDocument();
  expect(screen.getByText('Two-factor authentication')).toBeInTheDocument();
  expect(screen.getByText('Login recovery codes')).toBeInTheDocument();
  expect(screen.getByText('Unused codes: 8')).toBeInTheDocument();
  expect(screen.getByText('Confirmed')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Confirm saved codes' })).not.toBeInTheDocument();
  expect(mockUseQuery).toHaveBeenCalledWith(
    expect.objectContaining({ queryKey: ['login-recovery-codes'], enabled: true, retry: false }),
  );
});

test('offers confirmation for a pending replacement alongside the confirmed active set', () => {
  mockUseConfig.mockReturnValue({ cloudMode: false });
  mockUseTwoFactorStatusQuery.mockReturnValue({ isLoading: false });
  mockUseQuery.mockReturnValue({
    data: {
      remaining: 5,
      confirmed: true,
      canConfirm: true,
      pendingExpiresAt: Date.now() + 60000,
    },
  });
  render(<UserSecurityPage />);
  expect(screen.getByText('Confirmed')).toBeVisible();
  expect(screen.getByText('Unused codes: 5')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Confirm saved codes' })).toBeVisible();
});

test('hides password panel when cloudMode is enabled', () => {
  mockUseConfig.mockReturnValue({ cloudMode: true });
  mockUseTwoFactorStatusQuery.mockReturnValue({
    data: { isEnabled: false, isRequired: false, isConfigured: true },
    isLoading: false,
  });

  render(<UserSecurityPage />);

  expect(screen.queryByTestId('password-change-button')).not.toBeInTheDocument();
  expect(screen.getByText('Two-factor authentication')).toBeInTheDocument();
  expect(screen.queryByText('Login recovery codes')).not.toBeInTheDocument();
  expect(mockUseQuery).toHaveBeenCalledWith(
    expect.objectContaining({ enabled: false, retry: false }),
  );
});
