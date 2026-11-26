import { Button, Column, Label, Loading, Row, Text, TextField } from '@umami/react-zen';
import { useEffect, useId, useState } from 'react';
import { EmptyPlaceholder } from '@/components/common/EmptyPlaceholder';
import { useMessages, useSubscription, useUpdateQuery, useWebsite } from '@/components/hooks';
import { Video } from '@/components/icons';
import { LabeledSwitch } from '@/components/input/LabeledSwitch';
import { SelectField } from '@/components/input/SelectField';
import { openNewTab } from '@/lib/open-new-tab';
import {
  getRecorderCode,
  getRecorderConfig,
  isRecorderPermitEndpoint,
  type RecorderConfig,
} from '@/lib/recorder';

const RECORDER_NAME = 'recorder.js';

function SampleRateSlider({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const displayedValue = `${Math.round(value * 100)}%`;

  return (
    <Column gap="1" style={{ maxWidth: 360 }}>
      <Row alignItems="center" justifyContent="space-between">
        <Label htmlFor={id}>{label}</Label>
        <output htmlFor={id}>{displayedValue}</output>
      </Row>
      <input
        id={id}
        type="range"
        min={0.05}
        max={1}
        step={0.05}
        value={value}
        aria-valuetext={displayedValue}
        className="w-full accent-primary"
        onChange={event => onChange(event.currentTarget.valueAsNumber)}
      />
    </Column>
  );
}

export function WebsiteReplaySettings({ websiteId }: { websiteId: string }) {
  const website = useWebsite();
  const { t, labels, messages } = useMessages();
  const { hasFeature, cloudMode, isLoading } = useSubscription(website?.teamId);
  const { mutateAsync, touch, toast, isPending } = useUpdateQuery(`/websites/${websiteId}`);
  const config = getRecorderConfig(website?.replayConfig);

  const [replayEnabled, setReplayEnabled] = useState(config.replayEnabled === true);
  const [heatmapEnabled, setHeatmapEnabled] = useState(config.heatmapEnabled === true);
  const [sampleRate, setSampleRate] = useState(config.sampleRate ?? 0.15);
  const [heatmapSampleRate, setHeatmapSampleRate] = useState(config.heatmapSampleRate ?? 0.15);
  const [maskLevel, setMaskLevel] = useState(config.maskLevel ?? 'moderate');
  const [maxDuration, setMaxDuration] = useState(String(config.maxDuration ?? 300000));
  const [blockSelector, setBlockSelector] = useState(config.blockSelector ?? '');
  const [permitEndpoint, setPermitEndpoint] = useState(config.permitEndpoint ?? '');

  useEffect(() => {
    setReplayEnabled(config.replayEnabled === true);
    setHeatmapEnabled(config.heatmapEnabled === true);
    setSampleRate(config.sampleRate ?? 0.15);
    setHeatmapSampleRate(config.heatmapSampleRate ?? 0.15);
    setMaskLevel(config.maskLevel ?? 'moderate');
    setMaxDuration(String(config.maxDuration ?? 300000));
    setBlockSelector(config.blockSelector ?? '');
    setPermitEndpoint(config.permitEndpoint ?? '');
  }, [
    config.blockSelector,
    config.permitEndpoint,
    config.heatmapEnabled,
    config.heatmapSampleRate,
    config.maskLevel,
    config.maxDuration,
    config.replayEnabled,
    config.sampleRate,
  ]);

  const recorderUrl = cloudMode
    ? `${process.env.cloudUrl}/${RECORDER_NAME}`
    : `${window?.location?.origin || ''}${process.env.basePath || ''}/${RECORDER_NAME}`;

  const replayReady =
    !replayEnabled || (config.replayEnabled === true && config.maskLevel === 'strict');
  const recorderCode = replayReady ? getRecorderCode(recorderUrl, websiteId, permitEndpoint) : null;
  const invalidPermitEndpoint =
    permitEndpoint.length > 0 && !isRecorderPermitEndpoint(permitEndpoint);
  const sectionLabel = `${t(labels.replays)} & ${t(labels.heatmaps)}`;

  const saveRecorderConfig = async (nextConfig: RecorderConfig, rollback?: () => void) => {
    try {
      await mutateAsync(
        {
          replayConfig: nextConfig,
        },
        {
          onSuccess: async () => {
            toast(t(messages.saved));
            touch('websites');
            touch(`website:${websiteId}`);
          },
        },
      );
    } catch {
      rollback?.();
    }
  };

  const getNextConfig = (overrides: Partial<RecorderConfig> = {}): RecorderConfig => ({
    ...config,
    replayEnabled,
    heatmapEnabled,
    sampleRate,
    heatmapSampleRate,
    maskLevel,
    maxDuration: parseInt(maxDuration, 10) || 300000,
    blockSelector,
    permitEndpoint: permitEndpoint || null,
    ...overrides,
  });

  const handleReplayToggle = async (value: boolean) => {
    const previous = replayEnabled;

    setReplayEnabled(value);
    await saveRecorderConfig(getNextConfig({ replayEnabled: value }), () =>
      setReplayEnabled(previous),
    );
  };

  const handleHeatmapToggle = async (value: boolean) => {
    const previous = heatmapEnabled;

    setHeatmapEnabled(value);
    await saveRecorderConfig(getNextConfig({ heatmapEnabled: value }), () =>
      setHeatmapEnabled(previous),
    );
  };

  const handleSave = async () => {
    await saveRecorderConfig(getNextConfig());
  };

  if (isLoading) {
    return <Loading placement="absolute" />;
  }

  if (cloudMode && !hasFeature('replays')) {
    return (
      <Column gap="4">
        <Label>{sectionLabel}</Label>
        <EmptyPlaceholder
          icon={<Video />}
          title={t(messages.upgradeRequired, { plan: 'Business' })}
          description="Watch real user sessions and build heatmaps from real visitor behavior."
        >
          <Button
            variant="default"
            onClick={() => openNewTab(`${process.env.cloudUrl}/settings/billing`)}
          >
            {t(labels.upgrade)}
          </Button>
        </EmptyPlaceholder>
      </Column>
    );
  }

  return (
    <Column gap="4">
      <Label>{sectionLabel}</Label>
      <LabeledSwitch
        checked={replayEnabled}
        onCheckedChange={handleReplayToggle}
        disabled={isPending || invalidPermitEndpoint}
      >
        {t(labels.replays)}
      </LabeledSwitch>
      <LabeledSwitch
        checked={heatmapEnabled}
        onCheckedChange={handleHeatmapToggle}
        disabled={isPending || invalidPermitEndpoint}
      >
        {t(labels.heatmaps)}
      </LabeledSwitch>
      {(replayEnabled || heatmapEnabled) && (
        <>
          <TextField
            label="Site consent endpoint path"
            placeholder="/analytics-permit"
            value={permitEndpoint}
            onValueChange={setPermitEndpoint}
            autoComplete="off"
          />
          <Text color="muted">
            {invalidPermitEndpoint
              ? 'Enter a same-origin path without a query or fragment.'
              : permitEndpoint
                ? 'Your site must verify consent before returning a recorder permit.'
                : 'Enter a site-owned consent endpoint path to generate recorder code.'}
          </Text>
          {replayEnabled && !replayReady && (
            <Text color="muted">Select strict masking and save before using replay code.</Text>
          )}
          {recorderCode && (
            <>
              <Label>{t(labels.recorderCode)}</Label>
              <TextField
                value={recorderCode}
                readOnly
                allowCopy
                asTextArea
                resize="none"
                className="code-textarea"
              />
            </>
          )}
          {heatmapEnabled && (
            <SampleRateSlider
              label={`Heatmap ${t(labels.sampleRate).toLowerCase()}`}
              value={heatmapSampleRate}
              onChange={setHeatmapSampleRate}
            />
          )}
          {replayEnabled && (
            <>
              <SampleRateSlider
                label={`Replay ${t(labels.sampleRate).toLowerCase()}`}
                value={sampleRate}
                onChange={setSampleRate}
              />
              <Column gap="1">
                <Label>{t(labels.maskLevel)}</Label>
                <SelectField
                  value={maskLevel}
                  onChange={v => setMaskLevel(v as typeof maskLevel)}
                  style={{ maxWidth: '360px' }}
                  options={[
                    { value: 'strict', label: 'strict' },
                    { value: 'moderate', label: 'moderate' },
                  ]}
                />
              </Column>
              <Column gap="1">
                <Label>{t(labels.maxDuration)}</Label>
                <SelectField
                  value={maxDuration}
                  onChange={v => setMaxDuration(v as string)}
                  style={{ maxWidth: '360px' }}
                  options={[
                    { value: '300000', label: '5 minutes' },
                    { value: '600000', label: '10 minutes' },
                    { value: '900000', label: '15 minutes' },
                    { value: '1200000', label: '20 minutes' },
                  ]}
                />
              </Column>
              <Column gap="1">
                <Label>{t(labels.blockSelector)}</Label>
                <TextField value={blockSelector} onValueChange={setBlockSelector} />
              </Column>
            </>
          )}
          <Row>
            <Button
              variant="default"
              onClick={handleSave}
              disabled={isPending || invalidPermitEndpoint}
            >
              {t(labels.save)}
            </Button>
          </Row>
        </>
      )}
    </Column>
  );
}
