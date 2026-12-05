import { describe, expect, test } from 'vitest';
import {
  combineRetrospectiveDateTime,
  createLabResultsFormCompositeSchema,
  serializeRetrospectiveDateTime,
} from './lab-results-schema.resource';

const validationMessages = {
  invalidDate: 'Translated invalid date',
  dateRequired: 'Translated date required',
  timeRequired: 'Translated time required',
  invalidTime: 'Translated invalid time',
  timeFormatRequired: 'Translated time format required',
  nonexistentLocalTime: 'Translated nonexistent local time',
  futureDateTime: 'Translated future timestamp',
  beforeOrderActivation: 'Translated before activation',
};

const schema = (dateActivated?: string) =>
  createLabResultsFormCompositeSchema([], { rdeEnabled: true, dateActivated, validationMessages });

describe('lab results retrospective datetime schema', () => {
  test('combines date and 12-hour time in the browser local timezone and serializes with its offset', () => {
    const selected = combineRetrospectiveDateTime(new Date(2026, 3, 27), '02:30', 'PM');

    expect(selected).toEqual(new Date(2026, 3, 27, 14, 30));
    expect(serializeRetrospectiveDateTime(selected!)).toMatch(/2026-04-27T14:30:00[+-]\d{2}:\d{2}$/);
  });

  test('requires a date, valid time, and AM/PM', () => {
    const result = schema().safeParse({
      retrospectiveDate: null,
      retrospectiveTime: '',
      retrospectiveTimeFormat: '',
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map(({ path }) => path[0]);
      expect(paths).toContain('retrospectiveDate');
      expect(paths).toContain('retrospectiveTime');
      expect(paths).toContain('retrospectiveTimeFormat');
    }
  });

  test('rejects malformed times', () => {
    const result = schema().safeParse({
      retrospectiveDate: new Date(2026, 3, 27),
      retrospectiveTime: '25:99',
      retrospectiveTimeFormat: 'PM',
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some(({ path }) => path[0] === 'retrospectiveTime')).toBe(true);
    }
  });

  test('rejects a future result timestamp', () => {
    const future = new Date(Date.now() + 60 * 60 * 1000);
    const hours12 = future.getHours() % 12 || 12;
    const time = `${String(hours12).padStart(2, '0')}:${String(future.getMinutes()).padStart(2, '0')}`;

    const result = schema().safeParse({
      retrospectiveDate: future,
      retrospectiveTime: time,
      retrospectiveTimeFormat: future.getHours() >= 12 ? 'PM' : 'AM',
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some(({ message }) => message === validationMessages.futureDateTime)).toBe(true);
    }
  });

  test('rejects a result timestamp earlier than order activation', () => {
    const selectedDate = new Date(2026, 3, 27);
    const activated = new Date(2026, 3, 27, 15, 0).toISOString();
    const result = schema(activated).safeParse({
      retrospectiveDate: selectedDate,
      retrospectiveTime: '02:30',
      retrospectiveTimeFormat: 'PM',
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some(({ message }) => message.includes('activation'))).toBe(true);
    }
  });
});
