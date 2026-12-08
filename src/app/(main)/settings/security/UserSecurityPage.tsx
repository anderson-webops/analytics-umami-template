'use client';
import { useQueryClient } from '@tanstack/react-query';
import { Button, Column, Row, Switch, Text } from '@umami/react-zen';
import { useState } from 'react';
import { AppTooltip } from '@/components/common/AppTooltip';
import { Badge } from '@/components/common/Badge';
import { PageBody } from '@/components/common/PageBody';
import { PageHeader } from '@/components/common/PageHeader';
import { Panel } from '@/components/common/Panel';
import { useApi, useConfig, useMessages, useTwoFactorStatusQuery } from '@/components/hooks';
import { LoginRecoveryCodesModal } from '@/components/modals/LoginRecoveryCodesModal';
import { TwoFactorDisableModal } from '@/components/modals/TwoFactorDisableModal';
import { TwoFactorSetupModal } from '@/components/modals/TwoFactorSetupModal';
import { PasswordChangeButton } from './PasswordChangeButton';

export function UserSecurityPage() {
  const { t, labels, messages } = useMessages();
  const { cloudMode } = useConfig();
  const { data: status, isLoading } = useTwoFactorStatusQuery(true);
  const { get, useQuery } = useApi();
  const { data: recoveryStatus } = useQuery<{ remaining: number }>({
    queryKey: ['login-recovery-codes'],
    queryFn: () => get('/auth/recovery-codes'),
    retry: false,
    enabled: !cloudMode,
  });
  const queryClient = useQueryClient();
  const [showSetup, setShowSetup] = useState(false);
  const [showDisable, setShowDisable] = useState(false);
  const [recoveryAction, setRecoveryAction] = useState<'prepare' | 'confirm' | null>(null);

  const isEnabled = status?.isEnabled ?? false;
  const isRequired = status?.isRequired ?? false;
  const isConfigured = status?.isConfigured;
  const showConfigurationError = isConfigured === false;

  const handleToggle = (value: boolean) => {
    if (value) {
      setShowSetup(true);
    } else {
      setShowDisable(true);
    }
  };

  const handleSetupClose = () => {
    setShowSetup(false);
    queryClient.invalidateQueries({ queryKey: ['2fa-status'] });
  };

  const handleDisableSuccess = () => {
    setShowDisable(false);
    queryClient.invalidateQueries({ queryKey: ['2fa-status'] });
  };

  if (isLoading) return null;

  return (
    <PageBody>
      <Column gap="6">
        <PageHeader title={t(labels.security)} />
        {!cloudMode && (
          <Panel>
            <Column gap="4">
              <Row alignItems="center" gap="3">
                <Text weight="bold">{t(labels.password)}</Text>
              </Row>
              <Row>
                <PasswordChangeButton />
              </Row>
            </Column>
          </Panel>
        )}
        <Panel>
          <Column gap="4">
            <Row alignItems="center" gap="3">
              <Text weight="bold">{t(labels.twoFactorAuth)}</Text>
              {isEnabled ? (
                <Badge variant="good">{t(labels.twoFactorActive)}</Badge>
              ) : (
                <Badge variant="gray">{t(labels.twoFactorStatusNotConfigured)}</Badge>
              )}
            </Row>

            {showConfigurationError ? (
              <Text>{t(messages.twoFactorErrorNotConfigured)}</Text>
            ) : isEnabled ? (
              <Text>{t(messages.twoFactorActiveDescription)}</Text>
            ) : (
              <Text>{t(messages.twoFactorUserDescription)}</Text>
            )}

            {isConfigured === true && isEnabled && isRequired ? (
              <AppTooltip
                trigger={
                  <Row alignItems="center" gap="3">
                    <Switch
                      aria-label={t(labels.twoFactorEnable)}
                      checked={isEnabled}
                      disabled={isEnabled && isRequired}
                      onCheckedChange={handleToggle}
                    />
                    <Text>{t(labels.twoFactorEnable)}</Text>
                  </Row>
                }
              >
                {t(messages.twoFactorRequiredMessage)}
              </AppTooltip>
            ) : null}

            {isConfigured === true && !isEnabled ? (
              <Row alignItems="center" gap="3">
                <Switch
                  aria-label={t(labels.twoFactorEnable)}
                  checked={isEnabled}
                  disabled={isEnabled && isRequired}
                  onCheckedChange={handleToggle}
                />
                <Text>{t(labels.twoFactorEnable)}</Text>
              </Row>
            ) : null}

            {isConfigured === true && isEnabled && !isRequired ? (
              <Row alignItems="center" gap="3">
                <Switch
                  aria-label={t(labels.twoFactorEnable)}
                  checked={isEnabled}
                  disabled={isEnabled && isRequired}
                  onCheckedChange={handleToggle}
                />
                <Text>{t(labels.twoFactorEnable)}</Text>
              </Row>
            ) : null}

            {isConfigured === true && isEnabled && isRequired && (
              <Text size="sm" color="muted">
                {t(messages.twoFactorRequiredMessage)}
              </Text>
            )}
          </Column>
        </Panel>
        {!cloudMode && recoveryStatus && (
          <Panel>
            <Column gap="4">
              <Text weight="bold">Login recovery codes</Text>
              <Text>{recoveryStatus.remaining} unused codes</Text>
              <Row gap="2">
                <Button variant="outline" onClick={() => setRecoveryAction('prepare')}>
                  {recoveryStatus.remaining ? 'Replace codes' : 'Generate codes'}
                </Button>
                <Button variant="outline" onClick={() => setRecoveryAction('confirm')}>
                  Confirm saved codes
                </Button>
              </Row>
            </Column>
          </Panel>
        )}
      </Column>

      {showSetup && <TwoFactorSetupModal required={false} onClose={handleSetupClose} />}
      {recoveryAction && (
        <LoginRecoveryCodesModal
          initialAction={recoveryAction}
          onClose={() => setRecoveryAction(null)}
          onRotated={() => queryClient.invalidateQueries({ queryKey: ['login-recovery-codes'] })}
        />
      )}
      {showDisable && (
        <TwoFactorDisableModal
          onClose={() => setShowDisable(false)}
          onSuccess={handleDisableSuccess}
        />
      )}
    </PageBody>
  );
}
