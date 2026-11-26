import { useToast } from '@umami/react-zen';
import { useMessages, useModified } from '@/components/hooks';
import { Plus } from '@/components/icons';
import { DialogButton } from '@/components/input/DialogButton';
import { TeamMemberAddForm } from './TeamMemberAddForm';

export function TeamsMemberAddButton({
  teamId,
  onSave,
}: {
  teamId: string;
  onSave?: () => void;
  isAdmin?: boolean;
}) {
  const { t, labels, messages } = useMessages();
  const { toast } = useToast();
  const { touch } = useModified();

  const handleSave = async () => {
    toast(t(messages.saved));
    touch('teams:members');
    onSave?.();
  };

  return (
    <DialogButton
      icon={<Plus />}
      label={t(labels.addMember)}
      title={t(labels.addMember)}
      width="400px"
    >
      {({ close }) => <TeamMemberAddForm teamId={teamId} onSave={handleSave} onClose={close} />}
    </DialogButton>
  );
}
