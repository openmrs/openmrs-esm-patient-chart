import dayjs from 'dayjs';
import { getChartOptions, getPatientSeries } from './growth-chart.utils';
import { getReferenceSeries, type Observation } from './growth-chart.resource';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';

describe('growth-chart.utils', () => {
  describe('getReferenceSeries', () => {
    it('should return reference series for male', async () => {
      const result = await getReferenceSeries('male');
      expect(result.length).toBeGreaterThan(0);
      expect(result[0]).toHaveProperty('group');
      expect(result[0]).toHaveProperty('age');
      expect(result[0]).toHaveProperty('value');
    });

    it('should return reference series for female', async () => {
      const result = await getReferenceSeries('female');
      expect(result.length).toBeGreaterThan(0);
    });

    it('should return an empty series for unsupported genders', async () => {
      expect(await getReferenceSeries('unknown')).toEqual([]);
    });
  });

  describe('getPatientSeries', () => {
    const birthDate = dayjs('2023-01-01');
    const patientWeightLabel = 'Patient Weight';

    it('should transform observations to patient series', () => {
      const weights: Observation[] = [
        {
          id: '1',
          effectiveDateTime: '2023-02-01',
          value: 10,
          unit: 'kg',
          code: 'weight',
        },
      ];

      const result = getPatientSeries(weights, birthDate, patientWeightLabel);

      expect(result).toHaveLength(1);
      expect(result[0].group).toBe('Patient Weight');
      expect(result[0].value).toBe(10);
      expect(result[0].age).toBeCloseTo(1, 0); // 1 month
    });

    it('should filter out observations before birth date', () => {
      const weights: Observation[] = [
        {
          id: '1',
          effectiveDateTime: '2022-12-01',
          value: 10,
          unit: 'kg',
          code: 'weight',
        },
      ];

      const result = getPatientSeries(weights, birthDate, patientWeightLabel);

      expect(result).toHaveLength(0);
    });

    it('should filter out observations without a date or value', () => {
      const weights: Observation[] = [{ id: '1' }];

      const result = getPatientSeries(weights, birthDate, patientWeightLabel);

      expect(result).toHaveLength(0);
    });

    it('converts supported weights, preserves missing units and skips unsupported units', () => {
      const weights: Observation[] = [
        { id: '1', effectiveDateTime: '2023-02-01', value: 3500, unit: 'g' },
        { id: '2', effectiveDateTime: '2023-03-01', value: 8, unit: 'lb' },
        { id: '3', effectiveDateTime: '2023-04-01', value: 9 },
        { id: '4', effectiveDateTime: '2023-05-01', value: 10, unit: '[lb_av]' },
        { id: '5', effectiveDateTime: '2023-06-01', value: 12, unit: 'stone' },
      ];

      const result = getPatientSeries(weights, birthDate, patientWeightLabel);

      expect(result).toHaveLength(4);
      expect(result[0].value).toBe(3.5);
      expect(result[1].value).toBeCloseTo(8 * 0.45359237);
      expect(result[2].value).toBe(9);
      expect(result[3].value).toBeCloseTo(10 * 0.45359237);
    });

    it('should sort observations by age', () => {
      const weights: Observation[] = [
        {
          id: '1',
          effectiveDateTime: '2023-03-01',
          value: 12,
          unit: 'kg',
          code: 'weight',
        },
        {
          id: '2',
          effectiveDateTime: '2023-02-01',
          value: 10,
          unit: 'kg',
          code: 'weight',
        },
      ];

      const result = getPatientSeries(weights, birthDate, patientWeightLabel);

      expect(result).toHaveLength(2);
      expect(result[0].value).toBe(10);
      expect(result[1].value).toBe(12);
    });
  });

  describe('getChartOptions', () => {
    it('should return chart options object', () => {
      const t = (key: string, defaultValue: string) => defaultValue;
      const options = getChartOptions(t as unknown as TFunction);
      expect(options).toHaveProperty('title');
      expect(options).toHaveProperty('axes');
      expect(options).toHaveProperty('toolbar');
    });
  });
});
