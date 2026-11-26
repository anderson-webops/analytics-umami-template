'use client';
import { Column } from '@umami/react-zen';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMessages } from '@/components/hooks';
import { buildPath } from '@/lib/url';
import { ReportDialog } from '../ReportDialog';
import styles from './SessionModal.module.css';
import { SessionProfile } from './SessionProfile';

export function SessionProfileModal({
  websiteId,
  sessionId,
}: {
  websiteId: string;
  sessionId: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t, labels } = useMessages();

  const closeModal = () => {
    const query = Object.fromEntries(searchParams.entries());
    delete query.session;

    router.replace(buildPath(`/websites/${websiteId}/sessions`, query), { scroll: false });
  };

  return (
    <ReportDialog open className={styles.modal} ariaLabel={t(labels.session)} onClose={closeModal}>
      <Column height="100%" padding="10">
        <SessionProfile websiteId={websiteId} sessionId={sessionId} onClose={closeModal} />
      </Column>
    </ReportDialog>
  );
}
