import { Button } from '@umami/react-zen';
import { type ComponentProps, type CSSProperties, Fragment, useState } from 'react';
import { ControlledDialog } from '@/components/common/ControlledDialog';
import { DateDisplay } from '@/components/common/DateDisplay';
import { useMessages, useMobile } from '@/components/hooks';
import { DatePickerForm } from '@/components/metrics/DatePickerForm';
import { getMaxSelectableDate, parseDateRange } from '@/lib/date';
import { SelectField } from './SelectField';

export interface DateFilterProps
  extends Pick<
    ComponentProps<'button'>,
    'id' | 'name' | 'disabled' | 'onBlur' | 'ref' | 'aria-invalid' | 'aria-describedby'
  > {
  value?: string;
  onChange?: (value: string) => void;
  onValueChange?: (value: string) => void;
  showAllTime?: boolean;
  renderDate?: boolean;
  placement?: 'bottom' | 'bottom start';
  className?: string;
  buttonProps?: { style?: CSSProperties };
}

export function DateFilter({
  value,
  onChange,
  onValueChange,
  showAllTime,
  renderDate,
  placement = 'bottom',
  className,
  buttonProps,
  ...props
}: DateFilterProps) {
  const { t, labels } = useMessages();
  const [showPicker, setShowPicker] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const { startDate, endDate } = parseDateRange(value) || {};
  const { isMobile } = useMobile();

  const options = [
    { label: t(labels.today), value: '0day' },
    {
      label: t(labels.lastHours, { x: '24' }),
      value: '24hour',
    },
    {
      label: t(labels.thisWeek),
      value: '0week',
      divider: true,
    },
    {
      label: t(labels.lastDays, { x: '7' }),
      value: '7day',
    },
    {
      label: t(labels.thisMonth),
      value: '0month',
      divider: true,
    },
    {
      label: t(labels.lastDays, { x: '30' }),
      value: '30day',
    },
    {
      label: t(labels.lastDays, { x: '90' }),
      value: '90day',
    },
    { label: t(labels.thisYear), value: '0year' },
    {
      label: t(labels.lastMonths, { x: '6' }),
      value: '6month',
      divider: true,
    },
    {
      label: t(labels.lastMonths, { x: '12' }),
      value: '12month',
    },
    showAllTime && {
      label: t(labels.allTime),
      value: 'all',
      divider: true,
    },
    {
      label: t(labels.customRange),
      value: 'custom',
      divider: true,
    },
  ].filter(option => !!option);

  const changeValue = (next: string) => {
    onValueChange?.(next);
    onChange?.(next);
  };

  const handleChange = (next: string) => {
    setShowOptions(false);
    if (next === 'custom') {
      setShowPicker(true);
      return;
    }
    changeValue(next);
  };

  const handlePickerChange = (next: string) => {
    setShowPicker(false);
    changeValue(next);
  };

  const selectedValue = value?.endsWith(':all') ? 'all' : value;
  const renderValue = () => {
    return (value?.startsWith('range') || renderDate) && startDate && endDate ? (
      <DateDisplay startDate={startDate} endDate={endDate} />
    ) : (
      (options.find(option => option.value === selectedValue)?.label ?? t(labels.selectDate))
    );
  };

  return (
    <>
      {isMobile ? (
        <>
          <Button
            {...props}
            type="button"
            variant="outline"
            className={className}
            style={buttonProps?.style}
            aria-haspopup="dialog"
            aria-expanded={showOptions}
            onClick={() => setShowOptions(true)}
          >
            {renderValue()}
          </Button>
          <ControlledDialog
            open={showOptions}
            onOpenChange={setShowOptions}
            title={t(labels.selectDate)}
            fullscreen
          >
            <div className="flex flex-col gap-1">
              {options.map(option => (
                <Fragment key={option.value}>
                  {option.divider && <hr className="my-1 border-border" />}
                  <Button
                    type="button"
                    variant="ghost"
                    aria-pressed={option.value === selectedValue}
                    className="justify-start"
                    onClick={() => handleChange(option.value)}
                  >
                    {option.label}
                  </Button>
                </Fragment>
              ))}
            </div>
          </ControlledDialog>
        </>
      ) : (
        <SelectField
          {...props}
          className={className}
          style={buttonProps?.style}
          value={selectedValue}
          placeholder={t(labels.selectDate)}
          onChange={handleChange}
          renderValue={renderValue}
          popupProps={{
            side: 'bottom',
            align: placement === 'bottom start' ? 'start' : undefined,
            style: { minWidth: 200 },
          }}
          options={options}
        />
      )}
      {showPicker && (
        <ControlledDialog open={showPicker} onOpenChange={setShowPicker} title={t(labels.date)}>
          <DatePickerForm
            startDate={startDate}
            endDate={endDate}
            minDate={new Date(2000, 0, 1)}
            maxDate={getMaxSelectableDate()}
            onChange={handlePickerChange}
            onClose={() => setShowPicker(false)}
          />
        </ControlledDialog>
      )}
    </>
  );
}
