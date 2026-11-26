import { WebsiteExpandedView } from '@/app/(main)/websites/[websiteId]/WebsiteExpandedView';
import { useMessages, useMobile, useNavigation } from '@/components/hooks';
import styles from './ExpandedViewModal.module.css';
import { ReportDialog } from './ReportDialog';

export function ExpandedViewModal({
  websiteId,
  excludedIds,
}: {
  websiteId: string;
  excludedIds?: string[];
}) {
  const {
    router,
    query: { view },
    updateParams,
  } = useNavigation();
  const { isMobile } = useMobile();
  const { t, labels } = useMessages();

  const handleClose = () => {
    router.push(updateParams({ view: undefined }));
  };

  return (
    <ReportDialog
      open={!!view}
      onClose={handleClose}
      ariaLabel={t(labels.breakdown)}
      className={styles.dialog}
      style={{
        maxWidth: 1320,
        width: '100vw',
        height: isMobile ? '100dvh' : undefined,
        maxHeight: isMobile ? undefined : 'calc(100dvh - 40px)',
        overflow: 'hidden',
      }}
    >
      <WebsiteExpandedView websiteId={websiteId} excludedIds={excludedIds} onClose={handleClose} />
    </ReportDialog>
  );
}
