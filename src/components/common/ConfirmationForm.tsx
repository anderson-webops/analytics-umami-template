import { Box, Button, Form, FormButtons, FormSubmitButton } from '@umami/react-zen';
import type { ReactNode } from 'react';
import { useMessages } from '@/components/hooks';

export interface ConfirmationFormProps {
  message?: ReactNode;
  buttonLabel?: ReactNode;
  buttonVariant?: 'primary' | 'quiet' | 'danger';
  isLoading?: boolean;
  error?: string | Error;
  onConfirm?: () => void;
  onClose?: () => void;
}

const variants = { primary: 'default', quiet: 'ghost', danger: 'destructive' } as const;

export function ConfirmationForm({
  message,
  buttonLabel,
  buttonVariant,
  isLoading,
  error,
  onConfirm,
  onClose,
}: ConfirmationFormProps) {
  const { t, labels, getErrorMessage } = useMessages();

  return (
    <Form onSubmit={onConfirm} error={getErrorMessage(error)}>
      {message && <Box marginY="4">{message}</Box>}
      <FormButtons>
        <Button type="button" onClick={onClose}>
          {t(labels.cancel)}
        </Button>
        <FormSubmitButton
          data-test="button-confirm"
          loading={isLoading}
          variant={buttonVariant ? variants[buttonVariant] : undefined}
        >
          {buttonLabel || t(labels.ok)}
        </FormSubmitButton>
      </FormButtons>
    </Form>
  );
}
