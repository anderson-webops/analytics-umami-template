import { useToast } from '@umami/react-zen';
import { useMessages, useModified } from '@/components/hooks';
import { Plus } from '@/components/icons';
import { DialogButton } from '@/components/input/DialogButton';
import { TeamAddForm } from './TeamAddForm';

export function TeamsAddButton({
  onSave,
  isAdmin = false,
}: {
  onSave?: () => void;
  isAdmin?: boolean;
}) {
  const { t, labels, messages } = useMessages();
  const { toast } = useToast();
  const { touch } = useModified();

  const handleSave = async () => {
    toast(t(messages.saved));
    touch('teams');
    onSave?.();
  };

  return (
    <DialogButton
      variant="default"
      icon={<Plus />}
      label={t(labels.createTeam)}
      title={t(labels.createTeam)}
      width="400px"
    >
      {({ close }) => <TeamAddForm onSave={handleSave} onClose={close} isAdmin={isAdmin} />}
    </DialogButton>
  );
}
