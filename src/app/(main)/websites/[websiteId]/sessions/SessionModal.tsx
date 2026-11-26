'use client';
import { Column } from '@umami/react-zen';
import { SessionProfile } from '@/app/(main)/websites/[websiteId]/sessions/SessionProfile';
import { useMessages, useMobile, useNavigation, useShare } from '@/components/hooks';
import { canViewShareSection } from '@/lib/share';
import { ReportDialog } from '../ReportDialog';
import styles from './SessionModal.module.css';

export interface SessionModalProps {
  websiteId: string;
  className?: string;
  isOpen?: boolean;
}

export function SessionModal({ websiteId, className }: SessionModalProps) {
  const {
    router,
    pathname,
    query: { session },
    updateParams,
  } = useNavigation();
  const { isMobile } = useMobile();
  const { t, labels } = useMessages();
  const share = useShare();
  const isSharePage = pathname.includes('/share/');
  const canOpenSession = canViewShareSection(share?.parameters, 'sessions');
  const handleClose = () => {
    router.replace(updateParams({ session: undefined }), { scroll: false });
  };

  return (
    <ReportDialog
      open={!!session && canOpenSession}
      onClose={handleClose}
      ariaLabel={t(labels.session)}
      className={[styles.modal, className].filter(Boolean).join(' ')}
    >
      {session && canOpenSession && (
        <Column
          height="100%"
          paddingX={isMobile ? '6' : '10'}
          paddingTop="6"
          paddingBottom={isMobile ? '6' : '10'}
          minWidth="0"
          width="100%"
        >
          <SessionProfile
            websiteId={websiteId}
            sessionId={session}
            showReplays={!isSharePage}
            onClose={handleClose}
          />
        </Column>
      )}
    </ReportDialog>
  );
}
