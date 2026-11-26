'use client';
import { Column } from '@umami/react-zen';
import { useEffect, useState } from 'react';
import { ReplayPlayback } from '@/app/(main)/websites/[websiteId]/replays/[replayId]/ReplayPlayback';
import { useMessages, useNavigation } from '@/components/hooks';
import { buildPath } from '@/lib/url';
import type { ReplaySource } from '@/store/replays';
import { ReportDialog } from '../ReportDialog';
import styles from './ReplayModal.module.css';

export interface ReplayModalProps {
  websiteId: string;
  replayId?: string;
  replaySource?: ReplaySource;
  className?: string;
}

export function ReplayModal({ websiteId, replayId, replaySource, className }: ReplayModalProps) {
  const { t, labels } = useMessages();
  const {
    router,
    query: { replay },
    searchParams,
    updateParams,
  } = useNavigation();
  const activeReplayId = replayId || replay;
  const [replayOrientation, setReplayOrientation] = useState<'portrait' | 'landscape' | null>(null);

  useEffect(() => {
    if (activeReplayId) {
      setReplayOrientation(null);
    }
  }, [activeReplayId]);

  const modalClassName = [
    styles.modal,
    replayOrientation === 'portrait' ? styles.portrait : null,
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const handleClose = () => {
    if (replayId) {
      const query = Object.fromEntries(searchParams.entries());
      delete query.replay;

      router.push(buildPath(`/websites/${websiteId}/replays`, query));
    } else {
      router.push(updateParams({ replay: undefined }));
    }
  };

  return (
    <ReportDialog
      open={!!activeReplayId}
      onClose={handleClose}
      ariaLabel={t(labels.replay)}
      className={modalClassName}
    >
      <Column height="100%" padding="6">
        {activeReplayId && (
          <ReplayPlayback
            websiteId={websiteId}
            replayId={activeReplayId}
            replaySource={replaySource}
            onClose={handleClose}
            onReplayStateChange={setReplayOrientation}
          />
        )}
      </Column>
    </ReportDialog>
  );
}
