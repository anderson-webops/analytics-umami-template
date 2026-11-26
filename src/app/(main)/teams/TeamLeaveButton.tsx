import { useRouter } from 'next/navigation';
import { useLoginQuery, useMessages, useModified } from '@/components/hooks';
import { LogOut } from '@/components/icons';
import { DialogButton } from '@/components/input/DialogButton';
import { TeamLeaveForm } from './TeamLeaveForm';

export function TeamLeaveButton({ teamId, teamName }: { teamId: string; teamName: string }) {
  const { t, labels } = useMessages();
  const router = useRouter();
  const { user } = useLoginQuery();
  const { touch } = useModified();

  const handleLeave = async () => {
    touch('teams');
    router.push('/settings/teams');
  };

  return (
    <DialogButton
      icon={<LogOut />}
      label={t(labels.leave)}
      title={t(labels.leaveTeam)}
      width="400px"
    >
      {({ close }) => (
        <TeamLeaveForm
          teamId={teamId}
          userId={user.id}
          teamName={teamName}
          onSave={handleLeave}
          onClose={close}
        />
      )}
    </DialogButton>
  );
}
