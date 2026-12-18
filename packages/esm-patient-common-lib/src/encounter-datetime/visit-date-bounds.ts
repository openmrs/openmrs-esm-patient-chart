import { parseDate, type Visit } from '@openmrs/esm-framework';

export type VisitWindow = Pick<Visit, 'startDatetime' | 'stopDatetime'>;

/**
 * The datetime to use for a new encounter, given what the user chose. Encounters of an active visit are left
 * to the server to stamp ("now") unless the user chose a datetime. For a past visit "now" would be outside the
 * visit window, so the encounter is pinned to the visit start, as the order basket and the form engine do.
 */
export function resolveNewEncounterDatetime(chosen: Date | null | undefined, visit?: VisitWindow | null): Date | null {
  if (chosen) {
    return chosen;
  }
  return visit?.stopDatetime && visit?.startDatetime ? parseDate(visit.startDatetime as string) : null;
}
