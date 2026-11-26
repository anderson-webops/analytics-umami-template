import { Box, Button, Column, Icon, Row } from '@umami/react-zen';
import { useMemo, useState } from 'react';
import { AppTooltip } from '@/components/common/AppTooltip';
import { ControlledDialog } from '@/components/common/ControlledDialog';
import { Empty } from '@/components/common/Empty';
import { Panel } from '@/components/common/Panel';
import { useBoard, useMessages, useNavigation } from '@/components/hooks';
import { Pencil, Plus, X } from '@/components/icons';
import { getBoardEntity, getBoardType, getResolvedComponentEntity } from '@/lib/boards';
import type { BoardComponentConfig } from '@/lib/types';
import { getComponentDefinition } from '../boardComponentRegistry';
import { useBoardEntityAvailability } from '../useBoardEntityAvailability';
import { BoardComponentRenderer } from './BoardComponentRenderer';
import { BoardComponentSelect } from './BoardComponentSelect';

export function BoardEditColumn({
  id,
  component,
  canEdit,
  onRemove,
  onSetComponent,
  canRemove = true,
}: {
  id: string;
  component?: BoardComponentConfig;
  canEdit: boolean;
  onRemove: (id: string) => void;
  onSetComponent: (id: string, config: BoardComponentConfig | null) => void;
  canRemove?: boolean;
}) {
  const [showSelect, setShowSelect] = useState(false);
  const [showActions, setShowActions] = useState(false);
  const { board } = useBoard();
  const { t, labels } = useMessages();
  const { teamId } = useNavigation();
  const boardType = getBoardType(board);
  const { entityType: boardEntityType, entityId: boardEntityId } = getBoardEntity(board);
  const definition = component ? getComponentDefinition(component.type) : undefined;
  const { entityType, entityId } = getResolvedComponentEntity(board, component);
  const { isLoading, isUnavailable } = useBoardEntityAvailability(entityType, entityId);
  const renderedComponent = useMemo(() => {
    if (
      !component ||
      (!entityId && definition?.requiresWebsite !== false) ||
      isLoading ||
      isUnavailable
    ) {
      return null;
    }

    return (
      <BoardComponentRenderer config={component} websiteId={entityId} entityType={entityType} />
    );
  }, [component, definition?.requiresWebsite, entityId, entityType, isLoading, isUnavailable]);

  const handleSelect = (config: BoardComponentConfig) => {
    onSetComponent(id, config);
    setShowSelect(false);
  };

  const hasComponent = !!component;
  const canRemoveAction = hasComponent || canRemove;
  const title = component?.title;
  const description = component?.description;

  const handleRemove = () => {
    if (hasComponent) {
      onSetComponent(id, null);
    } else {
      onRemove(id);
    }
  };

  return (
    <Panel
      title={title}
      description={description}
      width="100%"
      height="100%"
      position="relative"
      onMouseEnter={() => setShowActions(true)}
      onMouseLeave={() => setShowActions(false)}
    >
      {canEdit && (showActions || !hasComponent) && (
        <Box
          position="absolute"
          top="50%"
          left="50%"
          zIndex={100}
          style={{ transform: 'translate(-50%, -50%)' }}
        >
          <Row
            gap="1"
            padding={hasComponent ? '2' : undefined}
            borderRadius={hasComponent || undefined}
            backgroundColor={hasComponent ? 'muted' : undefined}
          >
            <AppTooltip
              delay={0}
              trigger={
                <Button variant="outline" onClick={() => setShowSelect(true)}>
                  <Icon size="sm">{hasComponent ? <Pencil /> : <Plus />}</Icon>
                </Button>
              }
            >
              {t(hasComponent ? labels.edit : labels.selectComponent)}
            </AppTooltip>
            {canRemoveAction && (
              <AppTooltip
                delay={0}
                trigger={
                  <Button variant="outline" onClick={handleRemove}>
                    <Icon size="sm">
                      <X />
                    </Icon>
                  </Button>
                }
              >
                {t(labels.remove)}
              </AppTooltip>
            )}
          </Row>
        </Box>
      )}
      {renderedComponent && (
        <Column width="100%" height="100%" style={{ minHeight: 0 }}>
          <Box width="100%" flexGrow={1} overflow="auto" style={{ minHeight: 0 }}>
            {renderedComponent}
          </Box>
        </Column>
      )}
      {!isLoading && component && entityId && isUnavailable && (
        <Empty message="Selected item is no longer available." />
      )}
      <ControlledDialog
        open={showSelect}
        onOpenChange={setShowSelect}
        title={t(labels.selectComponent)}
        style={{ width: '1200px', maxWidth: 'calc(100vw - 40px)', padding: '32px' }}
      >
        <BoardComponentSelect
          teamId={teamId}
          boardType={boardType}
          boardEntityType={boardEntityType}
          boardEntityId={boardEntityId}
          initialConfig={component}
          onSelect={handleSelect}
          onClose={() => setShowSelect(false)}
        />
      </ControlledDialog>
    </Panel>
  );
}
