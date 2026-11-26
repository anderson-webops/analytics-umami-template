import { useMessages, useModified } from '@/components/hooks';
import { Plus } from '@/components/icons';
import { DialogButton } from '@/components/input/DialogButton';
import { ApiKeyAddForm } from './ApiKeyAddForm';

export function ApiKeyAddButton({ onSave }: { onSave?: () => void }) {
  const { t, labels } = useMessages();
  const { touch } = useModified();

  const handleSave = () => {
    touch('api-keys');
    onSave?.();
  };

  return (
    <DialogButton
      variant="default"
      icon={<Plus />}
      label={t(labels.createApiKey)}
      title={t(labels.createApiKey)}
      width="480px"
      dialogClassName="rr-block"
    >
      {({ close }) => <ApiKeyAddForm onSave={handleSave} onClose={close} />}
    </DialogButton>
  );
}
