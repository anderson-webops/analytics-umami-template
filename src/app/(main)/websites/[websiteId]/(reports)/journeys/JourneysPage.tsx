'use client';
import { Column, Grid, Row } from '@umami/react-zen';
import { useState } from 'react';
import { WebsiteControls } from '@/app/(main)/websites/[websiteId]/WebsiteControls';
import { Panel } from '@/components/common/Panel';
import { useDateRange, useMessages, useTimezone } from '@/components/hooks';
import { FilterButtons } from '@/components/input/FilterButtons';
import { SelectField } from '@/components/input/SelectField';
import { WebsiteValueComboBox } from '@/components/input/WebsiteValueComboBox';
import { TrafficProvenanceNotice } from '@/components/metrics/TrafficProvenanceNotice';
import { Journey } from './Journey';

const JOURNEY_STEPS = [2, 3, 4, 5, 6, 7];
const DEFAULT_STEP = 3;

export function JourneysPage({ websiteId }: { websiteId: string }) {
  const { t, labels } = useMessages();
  const { timezone } = useTimezone();
  const {
    dateRange: { startDate, endDate },
  } = useDateRange({ timezone });
  const [view, setView] = useState('all');
  const [steps, setSteps] = useState(DEFAULT_STEP);
  const [startStep, setStartStep] = useState('');
  const [endStep, setEndStep] = useState('');
  const stepType = view === 'events' ? 'event' : 'path';
  const additionalStepType = view === 'all' ? 'event' : undefined;

  const buttons = [
    {
      id: 'all',
      label: t(labels.all),
    },
    {
      id: 'views',
      label: t(labels.views),
    },
    {
      id: 'events',
      label: t(labels.events),
    },
  ];

  return (
    <Column gap>
      <WebsiteControls websiteId={websiteId} />
      <Grid columns="repeat(3, 1fr)" gap>
        <SelectField
          label={t(labels.steps)}
          value={steps}
          onChange={value => setSteps(Number(value))}
          options={JOURNEY_STEPS.map(step => ({ value: step, label: step }))}
        />
        <Column>
          <WebsiteValueComboBox
            label={t(labels.startStep)}
            websiteId={websiteId}
            type={stepType}
            additionalType={additionalStepType}
            startDate={startDate}
            endDate={endDate}
            value={startStep}
            onChange={setStartStep}
          />
        </Column>
        <Column>
          <WebsiteValueComboBox
            label={t(labels.endStep)}
            websiteId={websiteId}
            type={stepType}
            additionalType={additionalStepType}
            startDate={startDate}
            endDate={endDate}
            value={endStep}
            onChange={setEndStep}
          />
        </Column>
      </Grid>
      <Row justifyContent="flex-end">
        <FilterButtons items={buttons} value={view} onChange={setView} />
      </Row>
      <TrafficProvenanceNotice mayIncludeUnverifiedTraffic />
      <Panel height="900px" allowFullscreen>
        <Journey
          websiteId={websiteId}
          startDate={startDate}
          endDate={endDate}
          steps={steps}
          startStep={startStep}
          endStep={endStep}
          view={view}
        />
      </Panel>
    </Column>
  );
}
