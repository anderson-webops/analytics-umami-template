'use client';
import { Column, Grid } from '@umami/react-zen';
import { useState } from 'react';
import { WebsiteControls } from '@/app/(main)/websites/[websiteId]/WebsiteControls';
import { Empty } from '@/components/common/Empty';
import { useDateRange, useMessages, useTimezone } from '@/components/hooks';
import { SelectField } from '@/components/input/SelectField';
import { WebsiteValueComboBox } from '@/components/input/WebsiteValueComboBox';
import { Attribution } from './Attribution';

export function AttributionPage({ websiteId }: { websiteId: string }) {
  const [model, setModel] = useState('first-click');
  const [type, setType] = useState('path');
  const [step, setStep] = useState('');
  const { t, labels } = useMessages();
  const { timezone } = useTimezone();
  const {
    dateRange: { startDate, endDate },
  } = useDateRange({ timezone });
  const handleTypeChange = (value: any) => {
    setType(value as string);
    setStep('');
  };

  return (
    <Column gap="6">
      <WebsiteControls websiteId={websiteId} />
      <Grid columns={{ base: '1fr', md: '1fr 1fr 1fr' }} gap>
        <Column>
          <SelectField
            label={t(labels.model)}
            value={model}
            onChange={value => setModel(value as string)}
            options={[
              { value: 'first-click', label: t(labels.firstClick) },
              { value: 'last-click', label: t(labels.lastClick) },
            ]}
          />
        </Column>
        <Column>
          <SelectField
            label={t(labels.type)}
            value={type}
            onChange={handleTypeChange}
            options={[
              { value: 'path', label: t(labels.viewedPage) },
              { value: 'event', label: t(labels.triggeredEvent) },
            ]}
          />
        </Column>
        <Column>
          <WebsiteValueComboBox
            label={t(labels.conversionStep)}
            websiteId={websiteId}
            type={type}
            startDate={startDate}
            endDate={endDate}
            value={step}
            onChange={setStep}
          />
        </Column>
      </Grid>
      {step ? (
        <Attribution
          websiteId={websiteId}
          startDate={startDate}
          endDate={endDate}
          model={model}
          type={type}
          step={step}
        />
      ) : (
        <Empty />
      )}
    </Column>
  );
}
