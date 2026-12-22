/**
 * Whether the patient is deceased. The FHIR API sends `deceasedBoolean: true` and no `deceasedDateTime`
 * for a patient who is marked deceased without a death date, so checking `deceasedDateTime` alone misses them.
 */
export function isPatientDeceased(patient?: fhir.Patient | null): boolean {
  return Boolean(patient?.deceasedBoolean || patient?.deceasedDateTime);
}
