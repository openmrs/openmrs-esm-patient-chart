import { isDesktop, isPatientDeceased } from './utils';
import { vi, describe, it, expect } from 'vitest';

describe('isDesktop', () => {
  it('is true when layout = tablet', () => {
    expect(isDesktop('tablet')).toBeFalsy();
  });

  it('is true when layout = phone', () => {
    expect(isDesktop('phone')).toBeFalsy();
  });

  it('is false is desktop', () => {
    expect(isDesktop('small-desktop')).toBeTruthy();
    expect(isDesktop('large-desktop')).toBeTruthy();
  });
});

describe('isPatientDeceased', () => {
  it('returns true when deceasedBoolean is true', () => {
    expect(isPatientDeceased({ id: 'p1', deceasedBoolean: true })).toBe(true);
  });

  it('returns true when deceasedDateTime is set and deceasedBoolean is undefined', () => {
    expect(isPatientDeceased({ id: 'p1', deceasedDateTime: '2023-05-07T10:20:30Z' })).toBe(true);
  });

  it('returns true when deceasedDateTime is set even if deceasedBoolean is false', () => {
    expect(isPatientDeceased({ id: 'p1', deceasedBoolean: false, deceasedDateTime: '2023-05-07T10:20:30Z' })).toBe(
      true,
    );
  });

  it('returns false for living or missing patients', () => {
    expect(isPatientDeceased({ id: 'p1' })).toBe(false);
    expect(isPatientDeceased(null)).toBe(false);
    expect(isPatientDeceased(undefined)).toBe(false);
  });
});
