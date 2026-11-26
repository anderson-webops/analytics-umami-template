import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@umami/react-zen';
import { type ReactElement, useRef, useState } from 'react';
import { useDeleteQuery, useMessages, useModified } from '@/components/hooks';

export function UserDeleteForm({
  userId,
  username,
  open,
  trigger,
  onSave,
  onClose,
}: {
  userId: string;
  username: string;
  open?: boolean;
  trigger?: ReactElement;
  onSave?: () => void;
  onClose?: () => void;
}) {
  const { messages, labels, t, getErrorMessage } = useMessages();
  const { mutateAsync, error, isPending, reset } = useDeleteQuery(`/users/${userId}`);
  const { touch } = useModified();
  const [locallyOpen, setLocallyOpen] = useState(false);
  const dialogOpen = open ?? locallyOpen;
  const submitting = useRef(false);

  function close() {
    setLocallyOpen(false);
    onClose?.();
  }

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      reset();
      setLocallyOpen(true);
    } else if (!submitting.current) {
      close();
    }
  }

  const handleConfirm = async () => {
    if (!dialogOpen || submitting.current) return;

    submitting.current = true;
    try {
      await mutateAsync(null);
    } catch {
      return;
    } finally {
      submitting.current = false;
    }

    touch('users');
    touch(`users:${userId}`);
    onSave?.();
    close();
  };

  return (
    <AlertDialog open={dialogOpen} onOpenChange={handleOpenChange}>
      {trigger && <AlertDialogTrigger render={trigger} />}
      <AlertDialogContent style={{ width: 400, maxWidth: 'calc(100vw - 2rem)' }}>
        <AlertDialogTitle>{t(labels.deleteUser)}</AlertDialogTitle>
        <AlertDialogDescription>
          {t(messages.confirmDelete, { target: username })}
        </AlertDialogDescription>
        {error && <p role="alert">{getErrorMessage(error)}</p>}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>{t(labels.cancel)}</AlertDialogCancel>
          <AlertDialogAction
            type="button"
            variant="destructive"
            disabled={isPending}
            onClick={handleConfirm}
          >
            {t(labels.delete)}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
