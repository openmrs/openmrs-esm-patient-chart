import { describe, expect, it } from 'vitest';
import { resolveNewEncounterDatetime } from './visit-date-bounds';

const pastVisit = { startDatetime: '2024-03-20T08:00:00.000+0000', stopDatetime: '2024-03-20T17:00:00.000+0000' };
const activeVisit = { startDatetime: '2024-03-20T08:00:00.000+0000', stopDatetime: null };

describe('resolveNewEncounterDatetime', () => {
  it('uses the datetime the user chose', () => {
    const chosen = new Date('2024-03-20T10:00:00.000Z');

    expect(resolveNewEncounterDatetime(chosen, pastVisit)).toBe(chosen);
    expect(resolveNewEncounterDatetime(chosen, activeVisit)).toBe(chosen);
  });

  it('pins a new encounter of a past visit to the visit start', () => {
    expect(resolveNewEncounterDatetime(null, pastVisit)).toEqual(new Date('2024-03-20T08:00:00.000Z'));
  });

  it('leaves a new encounter of an active visit to the server to stamp', () => {
    expect(resolveNewEncounterDatetime(null, activeVisit)).toBeNull();
  });

  it('leaves the datetime to the server when a past visit has no start', () => {
    expect(resolveNewEncounterDatetime(null, { startDatetime: null, stopDatetime: pastVisit.stopDatetime })).toBeNull();
  });

  it('leaves the datetime to the server when there is no visit', () => {
    expect(resolveNewEncounterDatetime(undefined, undefined)).toBeNull();
    expect(resolveNewEncounterDatetime(null, null)).toBeNull();
  });
});
