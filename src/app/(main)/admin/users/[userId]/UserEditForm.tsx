import {
  Form,
  FormButtons,
  FormField,
  FormSubmitButton,
  PasswordField,
  TextField,
} from '@umami/react-zen';
import { useLoginQuery, useMessages, useUpdateQuery, useUser } from '@/components/hooks';
import { SelectField } from '@/components/input/SelectField';
import { ROLES } from '@/lib/constants';

export function UserEditForm({ userId, onSave }: { userId: string; onSave?: () => void }) {
  const { t, labels, messages, getErrorMessage } = useMessages();
  const user = useUser();
  const { user: login } = useLoginQuery();

  const { mutateAsync, error, toast, touch } = useUpdateQuery(`/users/${userId}`);

  const handleSubmit = async (data: any) => {
    await mutateAsync(data, {
      onSuccess: async () => {
        toast(t(messages.saved));
        touch('users');
        touch(`user:${user.id}`);
        onSave?.();
      },
    });
  };

  return (
    <Form onSubmit={handleSubmit} error={getErrorMessage(error)} values={user}>
      <FormField name="username" label={t(labels.username)}>
        <TextField data-test="input-username" />
      </FormField>
      <FormField
        name="password"
        label={t(labels.password)}
        rules={{
          minLength: { value: 8, message: t(messages.minPasswordLength, { n: '8' }) },
        }}
      >
        <PasswordField autoComplete="new-password" data-test="input-password" />
      </FormField>

      {user.id !== login.id && (
        <FormField name="role" label={t(labels.role)} rules={{ required: t(labels.required) }}>
          <SelectField
            data-test="dropdown-role"
            options={[
              {
                value: ROLES.viewOnly,
                label: t(labels.viewOnly),
                testId: 'dropdown-item-viewOnly',
              },
              { value: ROLES.user, label: t(labels.user), testId: 'dropdown-item-user' },
              { value: ROLES.admin, label: t(labels.admin), testId: 'dropdown-item-admin' },
            ]}
          />
        </FormField>
      )}
      <FormButtons>
        <FormSubmitButton data-test="button-submit" variant="default">
          {t(labels.save)}
        </FormSubmitButton>
      </FormButtons>
    </Form>
  );
}
