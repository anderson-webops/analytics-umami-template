import { Button, Icon, Text } from '@umami/react-zen';
import { useLoginQuery, useMessages } from '@/components/hooks';
import { Trash } from '@/components/icons';
import { UserDeleteForm } from './UserDeleteForm';

export function UserDeleteButton({
  userId,
  username,
  onDelete,
}: {
  userId: string;
  username: string;
  onDelete?: () => void;
}) {
  const { t, labels } = useMessages();
  const { user } = useLoginQuery();

  return (
    <UserDeleteForm
      userId={userId}
      username={username}
      onSave={onDelete}
      trigger={
        <Button disabled={userId === user?.id} data-test="button-delete">
          <Icon size="sm">
            <Trash />
          </Icon>
          <Text>{t(labels.delete)}</Text>
        </Button>
      }
    />
  );
}
