import { isDesktop as checkIfIsDesktop, type LayoutType } from '@openmrs/esm-framework';

export function isDesktop(layout: LayoutType) {
  return checkIfIsDesktop(layout);
}

/**
 * Determines whether a patient is marked deceased from their FHIR resource.
 * Uses `||` instead of `??` because FHIR/mock payloads can carry `deceasedBoolean: false` alongside `deceasedDateTime`.
 */
export function isPatientDeceased(patient?: fhir.Patient | null): boolean {
  return Boolean(patient?.deceasedBoolean || patient?.deceasedDateTime);
}
