import { describe, expect, it } from 'vitest';
import { type Concept } from '../../types';
import { extractMetaInformation } from './helper';

describe('extractMetaInformation', () => {
  // The same ranges as the shared assessValue tests in esm-patient-common-lib.
  const { getInterpretation } = extractMetaInformation({
    display: 'Potassium',
    lowAbsolute: 0,
    lowCritical: 10,
    lowNormal: 35,
    hiNormal: 100,
    hiCritical: 150,
    hiAbsolute: 200,
    units: 'mmol/L',
  } as Concept);

  it('flags a value at a critical limit as critical', () => {
    expect(getInterpretation('150')).toBe('CRITICALLY_HIGH');
    expect(getInterpretation('10')).toBe('CRITICALLY_LOW');
  });

  it('flags a value at an absolute limit as off scale', () => {
    expect(getInterpretation('200')).toBe('OFF_SCALE_HIGH');
    expect(getInterpretation('0')).toBe('OFF_SCALE_LOW');
  });

  it('keeps a value at a normal limit normal', () => {
    expect(getInterpretation('100')).toBe('NORMAL');
    expect(getInterpretation('35')).toBe('NORMAL');
  });

  it('flags values between the limits', () => {
    expect(getInterpretation('149.9')).toBe('HIGH');
    expect(getInterpretation('10.1')).toBe('LOW');
  });
});
