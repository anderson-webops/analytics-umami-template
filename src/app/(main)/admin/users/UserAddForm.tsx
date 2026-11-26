import {
  Button,
  Form,
  FormButtons,
  FormField,
  FormSubmitButton,
  PasswordField,
  TextField,
} from '@umami/react-zen';
import { useMessages, useUpdateQuery } from '@/components/hooks';
import { SelectField } from '@/components/input/SelectField';
import { ROLES } from '@/lib/constants';

export function UserAddForm({ onSave, onClose }) {
  const { mutateAsync, error, isPending } = useUpdateQuery(`/users`);
  const { t, labels, messages, getErrorMessage } = useMessages();

  const handleSubmit = async (data: any) => {
    await mutateAsync(data, {
      onSuccess: async () => {
        onSave(data);
        onClose();
      },
    });
  };

  return (
    <Form onSubmit={handleSubmit} error={getErrorMessage(error)}>
      <FormField
        label={t(labels.username)}
        name="username"
        rules={{ required: t(labels.required) }}
      >
        <TextField autoComplete="new-username" data-test="input-username" />
      </FormField>
      <FormField
        label={t(labels.password)}
        name="password"
        rules={{
          required: t(labels.required),
          minLength: { value: 8, message: t(messages.minPasswordLength, { n: '8' }) },
        }}
      >
        <PasswordField autoComplete="new-password" data-test="input-password" />
      </FormField>
      <FormField label={t(labels.role)} name="role" rules={{ required: t(labels.required) }}>
        <SelectField
          data-test="dropdown-role"
          options={[
            { value: ROLES.viewOnly, label: t(labels.viewOnly), testId: 'dropdown-item-viewOnly' },
            { value: ROLES.user, label: t(labels.user), testId: 'dropdown-item-user' },
            { value: ROLES.admin, label: t(labels.admin), testId: 'dropdown-item-admin' },
          ]}
        />
      </FormField>
      <FormButtons>
        <Button disabled={isPending} onClick={onClose}>
          {t(labels.cancel)}
        </Button>
        <FormSubmitButton variant="default" data-test="button-submit" disabled={false}>
          {t(labels.save)}
        </FormSubmitButton>
      </FormButtons>
    </Form>
  );
}
