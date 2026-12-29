'use client';
import {
  Button,
  Column,
  Form,
  FormButtons,
  FormField,
  FormSubmitButton,
  PasswordField,
  Text,
  TextField,
} from '@umami/react-zen';
import { useState } from 'react';
import { useMessages, useUpdateQuery } from '@/components/hooks';
import { useRecoveryExpired } from '@/components/hooks/useRecoveryExpired';
import { SecurityDialog } from './SecurityDialog';

export function LoginRecoveryCodesModal({
  initialAction = 'prepare',
  pendingExpiresAt,
  superseded,
  onClose,
  onRotated,
  target,
}: {
  initialAction?: 'prepare' | 'confirm';
  pendingExpiresAt?: number | null;
  superseded?: boolean;
  onClose: () => void;
  onRotated?: () => void;
  target?: { id: string; username: string };
}) {
  const { t, labels, getErrorMessage } = useMessages();
  const { mutateAsync, error, isPending } = useUpdateQuery('/auth/recovery-codes');
  const [codes, setCodes] = useState<string[] | null>(() =>
    initialAction === 'confirm' && !target ? [] : null,
  );
  const [saved, setSaved] = useState(false);
  const [expiresAt, setExpiresAt] = useState(pendingExpiresAt);
  const expired = useRecoveryExpired(expiresAt);

  const handleSubmit = async ({ password }: { password: string }) => {
    const response = await mutateAsync({
      action: 'prepare',
      password,
      ...(target ? { userId: target.id } : {}),
    }).catch(() => null);
    if (!response) return;
    setExpiresAt(response.pendingExpiresAt);
    setCodes(response.recoveryCodes);
  };

  const handleConfirm = async ({
    password,
    recoveryCode,
  }: {
    password: string;
    recoveryCode: string;
  }) => {
    if (!saved || superseded || expired) return;
    const response = await mutateAsync({
      action: 'confirm',
      password,
      recoveryCode,
      saved: true,
    }).catch(() => null);
    if (response?.confirmed !== true) return;
    onRotated?.();
    onClose();
  };

  return (
    <SecurityDialog
      title={target ? t('loginRecovery.issue') : t('loginRecovery.title')}
      onDismiss={onClose}
      style={{ maxWidth: '95vw' }}
    >
      {expired || superseded ? (
        <Column gap="4">
          <Text role="alert">{t('message.recovery-preparation-invalid')}</Text>
          <FormButtons>
            <Button type="button" onClick={onClose}>
              {t(labels.close)}
            </Button>
          </FormButtons>
        </Column>
      ) : codes ? (
        <Column gap="4">
          <Text>
            {target
              ? t('loginRecovery.deliver', { username: target.username })
              : codes.length
                ? t('loginRecovery.save')
                : t('loginRecovery.proof')}
          </Text>
          <Column gap="2">
            {codes.map(code => (
              <code key={code} style={{ overflowWrap: 'anywhere', userSelect: 'all' }}>
                {code}
              </code>
            ))}
          </Column>
          <label>
            <input
              type="checkbox"
              checked={saved}
              onChange={event => setSaved(event.target.checked)}
            />{' '}
            {target ? t('loginRecovery.delivered') : t('loginRecovery.saved')}
          </label>
          {target ? (
            <FormButtons>
              <Button type="button" variant="default" onClick={onClose} disabled={!saved}>
                {t(labels.close)}
              </Button>
            </FormButtons>
          ) : (
            <Form
              onSubmit={handleConfirm}
              error={getErrorMessage(error)}
              defaultValues={{ password: '', recoveryCode: '' }}
            >
              <FormField
                label={t(labels.currentPassword)}
                name="password"
                rules={{ required: t(labels.required) }}
              >
                <PasswordField autoComplete="current-password" />
              </FormField>
              <FormField
                label={t('loginRecovery.code')}
                name="recoveryCode"
                rules={{ required: t(labels.required) }}
              >
                <TextField autoComplete="off" spellCheck={false} />
              </FormField>
              <FormButtons>
                <Button type="button" onClick={onClose} disabled={isPending}>
                  {t(labels.cancel)}
                </Button>
                <FormSubmitButton variant="default" disabled={!saved || isPending}>
                  {t('loginRecovery.confirm')}
                </FormSubmitButton>
              </FormButtons>
            </Form>
          )}
        </Column>
      ) : (
        <Form
          onSubmit={handleSubmit}
          error={getErrorMessage(error)}
          defaultValues={{ password: '' }}
        >
          <Text>{t('loginRecovery.rotation')}</Text>
          <FormField
            label={t(labels.currentPassword)}
            name="password"
            rules={{ required: t(labels.required) }}
          >
            <PasswordField autoComplete="current-password" />
          </FormField>
          <FormButtons>
            <Button type="button" onClick={onClose} disabled={isPending}>
              {t(labels.cancel)}
            </Button>
            <FormSubmitButton variant="default" disabled={isPending}>
              {t('loginRecovery.generate')}
            </FormSubmitButton>
          </FormButtons>
        </Form>
      )}
    </SecurityDialog>
  );
}
