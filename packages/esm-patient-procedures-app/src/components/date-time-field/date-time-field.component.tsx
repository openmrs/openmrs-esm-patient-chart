import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SelectItem, TimePicker, TimePickerSelect } from '@carbon/react';
import { OpenmrsDatePicker, ResponsiveWrapper } from '@openmrs/esm-framework';
import styles from './date-time-field.scss';

const TIME_PATTERN = /^(1[0-2]|0?[1-9]):([0-5]\d)$/;

const formatTime = (date: Date | null | undefined): string => {
  if (!date) return '';
  const hours24 = date.getHours();
  const hours12 = hours24 % 12 === 0 ? 12 : hours24 % 12;
  return `${String(hours12).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
};

const getMeridiem = (date: Date | null | undefined): 'AM' | 'PM' => {
  if (!date) return 'AM';
  return date.getHours() >= 12 ? 'PM' : 'AM';
};

const to24Hour = (hours12: number, meridiem: 'AM' | 'PM'): number => {
  if (meridiem === 'AM') return hours12 === 12 ? 0 : hours12;
  return hours12 === 12 ? 12 : hours12 + 12;
};

/** Returns the 24-hour time, or `null` when the text isn't a 12-hour `hh:mm` time. */
const parseTime = (time: string, meridiem: 'AM' | 'PM'): { hours: number; minutes: number } | null => {
  const match = TIME_PATTERN.exec(time);
  return match ? { hours: to24Hour(Number(match[1]), meridiem), minutes: Number(match[2]) } : null;
};

type DateTimeFieldProps = {
  idPrefix: string;
  value: Date | null | undefined;
  onChange: (next: Date | null) => void;
  /** Called with `false` while a date is set and the time is empty or invalid, so that the form can block saving. */
  onTimeValidityChange?: (isValid: boolean) => void;
  invalid?: boolean;
  invalidText?: string;
  minDate?: Date | null;
  maxDate?: Date | null;
};

export const DateTimeField = ({
  idPrefix,
  value,
  onChange,
  onTimeValidityChange,
  invalid,
  invalidText,
  minDate,
  maxDate,
}: DateTimeFieldProps) => {
  const { t } = useTranslation();
  const dateValue = value ?? null;
  // Kept separately from `value`, which can't hold a partly typed time or a time without a date
  const [time, setTime] = useState(() => formatTime(dateValue));
  const [meridiem, setMeridiem] = useState(() => getMeridiem(dateValue));
  const isTimeInvalid = Boolean(dateValue) && !parseTime(time, meridiem);

  const update = (nextDate: Date | null, nextTime: string, nextMeridiem: 'AM' | 'PM') => {
    const parsedTime = parseTime(nextTime, nextMeridiem);
    setTime(nextTime);
    setMeridiem(nextMeridiem);
    onTimeValidityChange?.(!nextDate || Boolean(parsedTime));

    if (!nextDate) {
      onChange(null);
      return;
    }

    const merged = new Date(nextDate);
    merged.setHours(
      parsedTime?.hours ?? dateValue?.getHours() ?? 0,
      parsedTime?.minutes ?? dateValue?.getMinutes() ?? 0,
      0,
      0,
    );
    onChange(merged);
  };

  const handleDateChange = (next: Date | null | undefined) => {
    // Show the midnight default when a date is first picked, since that is what gets saved
    const isFirstDate = !dateValue && !time;
    if (next && isFirstDate) {
      update(next, '12:00', 'AM');
      return;
    }
    update(next ?? null, time, meridiem);
  };

  const handleTimeChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    update(dateValue, event.target.value, meridiem);
  };

  const handleMeridiemChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    update(dateValue, time, event.target.value as 'AM' | 'PM');
  };

  return (
    <div className={styles.dateTimeFieldGroup}>
      <ResponsiveWrapper>
        <OpenmrsDatePicker
          value={dateValue}
          onChange={handleDateChange}
          id={`${idPrefix}-date`}
          labelText={t('date', 'Date')}
          invalid={invalid}
          invalidText={invalidText}
          minDate={minDate ?? undefined}
          maxDate={maxDate ?? undefined}
        />
      </ResponsiveWrapper>
      <TimePicker
        id={`${idPrefix}-time`}
        labelText={t('time', 'Time')}
        placeholder="hh:mm"
        pattern="(1[0-2]|0?[1-9]):[0-5][0-9]"
        maxLength={5}
        value={time}
        invalid={isTimeInvalid}
        invalidText={t('invalidTime', 'Enter a time between 01:00 and 12:59')}
        onChange={handleTimeChange}
        disabled={!dateValue}
      >
        <TimePickerSelect
          id={`${idPrefix}-meridiem`}
          aria-label={t('amPm', 'AM/PM')}
          value={meridiem}
          onChange={handleMeridiemChange}
          disabled={!dateValue}
        >
          <SelectItem value="AM" text={t('am', 'AM')} />
          <SelectItem value="PM" text={t('pm', 'PM')} />
        </TimePickerSelect>
      </TimePicker>
    </div>
  );
};
