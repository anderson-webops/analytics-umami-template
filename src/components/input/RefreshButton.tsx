import { Icon, LoadingButton } from '@umami/react-zen';
import { AppTooltip } from '@/components/common/AppTooltip';
import { useDateRange, useMessages } from '@/components/hooks';
import { RefreshCw } from '@/components/icons';
import { setWebsiteDateRange } from '@/store/websites';

export function RefreshButton({
  websiteId,
  isLoading,
}: {
  websiteId: string;
  isLoading?: boolean;
}) {
  const { t, labels } = useMessages();
  const { dateRange } = useDateRange();

  function handleClick() {
    if (!isLoading && dateRange) {
      setWebsiteDateRange(websiteId, dateRange);
    }
  }

  return (
    <AppTooltip
      trigger={
        <LoadingButton loading={isLoading} onClick={handleClick}>
          <Icon>
            <RefreshCw />
          </Icon>
        </LoadingButton>
      }
    >
      {t(labels.refresh)}
    </AppTooltip>
  );
}
