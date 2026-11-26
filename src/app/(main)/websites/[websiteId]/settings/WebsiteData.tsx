import { Column } from '@umami/react-zen';
import { ActionForm } from '@/components/common/ActionForm';
import {
  useLoginQuery,
  useMessages,
  useModified,
  useNavigation,
  useUserTeamsQuery,
} from '@/components/hooks';
import { DialogButton } from '@/components/input/DialogButton';
import { ROLES } from '@/lib/constants';
import { WebsiteDeleteForm } from './WebsiteDeleteForm';
import { WebsiteResetForm } from './WebsiteResetForm';
import { WebsiteTransferForm } from './WebsiteTransferForm';

export function WebsiteData({ websiteId, onSave }: { websiteId: string; onSave?: () => void }) {
  const { t, labels, messages } = useMessages();
  const { user } = useLoginQuery();
  const { touch } = useModified();
  const { router, pathname, teamId, renderUrl } = useNavigation();
  const { data: teams } = useUserTeamsQuery(user.id);
  const isAdmin = pathname.startsWith('/admin');

  const canTransferWebsite =
    (
      (!teamId &&
        teams?.data?.filter(({ members }) =>
          members.find(
            ({ role, userId }) =>
              [ROLES.teamOwner, ROLES.teamManager].includes(role) && userId === user.id,
          ),
        )) ||
      []
    ).length > 0 ||
    (teamId &&
      !!teams?.data
        ?.find(({ id }) => id === teamId)
        ?.members.find(({ role, userId }) => role === ROLES.teamOwner && userId === user.id));

  const handleSave = () => {
    touch('websites');
    onSave?.();
    router.push(renderUrl(`/websites`));
  };

  const handleReset = async () => {
    onSave?.();
  };

  return (
    <Column gap="6">
      {!isAdmin && (
        <ActionForm label={t(labels.transferWebsite)} description={t(messages.transferWebsite)}>
          <DialogButton
            disabled={!canTransferWebsite}
            label={t(labels.transfer)}
            title={t(labels.transferWebsite)}
            width="400px"
          >
            {({ close }) => (
              <WebsiteTransferForm websiteId={websiteId} onSave={handleSave} onClose={close} />
            )}
          </DialogButton>
        </ActionForm>
      )}

      <ActionForm label={t(labels.resetWebsite)} description={t(messages.resetWebsiteWarning)}>
        <DialogButton label={t(labels.reset)} title={t(labels.resetWebsite)} width="400px">
          {({ close }) => (
            <WebsiteResetForm websiteId={websiteId} onSave={handleReset} onClose={close} />
          )}
        </DialogButton>
      </ActionForm>

      <ActionForm label={t(labels.deleteWebsite)} description={t(messages.deleteWebsiteWarning)}>
        <DialogButton
          data-test="button-delete"
          variant="destructive"
          label={t(labels.delete)}
          title={t(labels.deleteWebsite)}
          width="400px"
        >
          {({ close }) => (
            <WebsiteDeleteForm websiteId={websiteId} onSave={handleSave} onClose={close} />
          )}
        </DialogButton>
      </ActionForm>
    </Column>
  );
}
