import { useRouter } from 'next/navigation';
import { ActionForm } from '@/components/common/ActionForm';
import { useMessages, useModified } from '@/components/hooks';
import { DialogButton } from '@/components/input/DialogButton';
import { TeamDeleteForm } from './TeamDeleteForm';

export function TeamManage({ teamId }: { teamId: string }) {
  const { t, labels, messages } = useMessages();
  const router = useRouter();
  const { touch } = useModified();

  const handleLeave = async () => {
    touch('teams');
    router.push('/settings/teams');
  };

  return (
    <ActionForm label={t(labels.deleteTeam)} description={t(messages.deleteTeamWarning)}>
      <DialogButton
        variant="destructive"
        label={t(labels.delete)}
        title={t(labels.deleteTeam)}
        width="400px"
      >
        {({ close }) => <TeamDeleteForm teamId={teamId} onSave={handleLeave} onClose={close} />}
      </DialogButton>
    </ActionForm>
  );
}
