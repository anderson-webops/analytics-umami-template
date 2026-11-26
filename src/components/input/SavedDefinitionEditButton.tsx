import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Icon,
  Text,
} from '@umami/react-zen';
import { type ReactNode, useRef, useState } from 'react';
import { useMessages } from '@/components/hooks';
import { useDeleteQuery } from '@/components/hooks/queries/useDeleteQuery';
import { Edit, MoreHorizontal, Trash } from '@/components/icons';
import { DialogButton } from './DialogButton';

export function SavedDefinitionEditButton({
  id,
  websiteId,
  name,
  type,
  title,
  width,
  height,
  minWidth,
  minHeight,
  children,
  onDelete,
}: {
  id: string;
  websiteId: string;
  name: string;
  type: string;
  title?: ReactNode;
  width?: string;
  height?: string;
  minWidth?: string;
  minHeight?: string;
  onDelete?: () => void;
  children: ({ close }: { close: () => void }) => ReactNode;
}) {
  const { t, labels, messages, getErrorMessage } = useMessages();
  const [showEdit, setShowEdit] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const submitting = useRef(false);
  const { mutateAsync, touch, reset, error, isPending } = useDeleteQuery(
    `/websites/${websiteId}/${type}s/${id}`,
  );

  const handleClose = () => {
    setShowEdit(false);
    setShowDelete(false);
  };

  const handleDelete = async () => {
    if (!showDelete || submitting.current) return;

    submitting.current = true;
    try {
      await mutateAsync(null);
    } catch {
      return;
    } finally {
      submitting.current = false;
    }

    touch(`websites:${type}s`);
    setShowDelete(false);
    onDelete?.();
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" aria-label={t(labels.actions)} />}>
          <Icon>
            <MoreHorizontal />
          </Icon>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="bottom">
          <DropdownMenuItem onClick={() => setShowEdit(true)}>
            <Icon>
              <Edit />
            </Icon>
            <Text>{t(labels.edit)}</Text>
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => {
              reset();
              setShowDelete(true);
            }}
          >
            <Icon>
              <Trash />
            </Icon>
            <Text>{t(labels.delete)}</Text>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DialogButton
        isOpen={showEdit}
        onOpenChange={open => !open && handleClose()}
        title={title}
        width={width}
        height={height}
        minWidth={minWidth}
        minHeight={minHeight}
      >
        {children}
      </DialogButton>
      <AlertDialog
        open={showDelete}
        onOpenChange={open => {
          if (!open && !submitting.current) handleClose();
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>{t(labels.delete)}</AlertDialogTitle>
          <AlertDialogDescription>
            {t(messages.confirmDelete, { target: name })}
          </AlertDialogDescription>
          {error && <p role="alert">{getErrorMessage(error)}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>{t(labels.cancel)}</AlertDialogCancel>
            <AlertDialogAction
              type="button"
              variant="destructive"
              disabled={isPending}
              onClick={handleDelete}
            >
              {t(labels.delete)}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
