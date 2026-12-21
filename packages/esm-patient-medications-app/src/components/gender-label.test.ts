import { describe, expect, it } from 'vitest';
import { type TFunction } from 'i18next';
import { getGenderLabel } from './medications-details-table.component';

describe('getGenderLabel', () => {
  const translations = { female: 'Translated female', male: 'Translated male', other: 'Translated other' };
  const t = ((key: string, defaultValue: string) => translations[key] ?? defaultValue) as unknown as TFunction;

  it('returns the translation of a FHIR gender code', () => {
    expect(getGenderLabel('female', t)).toBe('Translated female');
    expect(getGenderLabel('male', t)).toBe('Translated male');
    expect(getGenderLabel('other', t)).toBe('Translated other');
  });

  it('falls back to the English label when there is no translation', () => {
    expect(getGenderLabel('unknown', t)).toBe('Unknown');
  });

  it('returns any other value as it is, and an empty string when there is none', () => {
    expect(getGenderLabel('F', t)).toBe('F');
    expect(getGenderLabel(undefined, t)).toBe('');
  });
});
