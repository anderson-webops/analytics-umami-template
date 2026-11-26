import { Button, Icon, Text } from '@umami/react-zen';
import Papa from 'papaparse';
import { AppTooltip } from '@/components/common/AppTooltip';
import { useMessages } from '@/components/hooks';
import { Download } from '@/components/icons';
import { sanitizeCsvData } from '@/lib/csv';

export function DownloadButton({
  filename = 'data',
  data,
}: {
  filename?: string;
  data?: any;
  onClick?: () => void;
}) {
  const { t, labels } = useMessages();

  const handleClick = async () => {
    downloadCsv(`${filename}.csv`, Papa.unparse(sanitizeCsvData(data)));
  };

  return (
    <AppTooltip
      delay={0}
      trigger={
        <Button variant="ghost" onClick={handleClick} disabled={!data || data.length === 0}>
          <Icon>
            <Download />
          </Icon>
        </Button>
      }
    >
      <Text size="sm">{t(labels.download)}</Text>
    </AppTooltip>
  );
}

function downloadCsv(filename: string, data: any) {
  const blob = new Blob([data], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();

  URL.revokeObjectURL(url);
}
