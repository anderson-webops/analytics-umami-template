import { useToast } from '@umami/react-zen';
import { useMessages, useModified } from '@/components/hooks';
import { Plus } from '@/components/icons';
import { DialogButton } from '@/components/input/DialogButton';
import { UserAddForm } from './UserAddForm';

export function UserAddButton({ onSave }: { onSave?: () => void }) {
  const { t, labels, messages } = useMessages();
  const { toast } = useToast();
  const { touch } = useModified();

  const handleSave = () => {
    toast(t(messages.saved));
    touch('users');
    onSave?.();
  };

  return (
    <DialogButton
      variant="default"
      data-test="button-create-user"
      icon={<Plus />}
      label={t(labels.createUser)}
      title={t(labels.createUser)}
      width="400px"
    >
      {({ close }) => <UserAddForm onSave={handleSave} onClose={close} />}
    </DialogButton>
  );
}
