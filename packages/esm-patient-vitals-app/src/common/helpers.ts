import dayjs from 'dayjs';
import { type OpenmrsResource } from '@openmrs/esm-framework';

import { type ConceptMetadata } from '../common';
import type { FHIRInterpretation, ObsReferenceRanges, ObservationInterpretation } from './types';
import { type VitalsBiometricsFormData } from '../vitals-biometrics-form/schema';
import { type VitalsAndBiometricsFieldValuesMap } from './data.resource';
import { type BiometricsConfigObject } from '../config-schema';

/**
 * Calculates the BMI, rounded to one decimal place, from a weight and a height in the units of
 * their concepts. A weight in lb, lbs or g and a height in m or in are converted first, like the
 * vitals form does; any other unit is read as kg for the weight and cm for the height.
 */
export function calculateBodyMassIndex(weight: number, height: number, weightUnit?: string, heightUnit?: string) {
  if (weight > 0 && height > 0) {
    let weightInKg = weight;
    if (weightUnit === 'lb' || weightUnit === 'lbs') {
      weightInKg = weight * 0.45359237;
    } else if (weightUnit === 'g') {
      weightInKg = weight / 1000;
    }

    let heightInM = height / 100;
    if (heightUnit === 'm') {
      heightInM = height;
    } else if (heightUnit === 'in') {
      heightInM = height * 0.0254;
    }

    return Number((weightInKg / heightInM ** 2).toFixed(1));
  }
  return null;
}

export function assessValue(value: number | undefined, range?: ObsReferenceRanges): ObservationInterpretation {
  if (range && value != null) {
    if (range.hiCritical != null && value >= range.hiCritical) {
      return 'critically_high';
    }

    if (range.hiNormal != null && value > range.hiNormal) {
      return 'high';
    }

    if (range.lowCritical != null && value <= range.lowCritical) {
      return 'critically_low';
    }

    if (range.lowNormal != null && value < range.lowNormal) {
      return 'low';
    }
  }

  return 'normal';
}

export function mapFhirInterpretationToObservationInterpretation(
  interpretation: FHIRInterpretation,
): ObservationInterpretation {
  const normalized = interpretation?.trim();
  switch (normalized) {
    case 'Critically Low':
      return 'critically_low';
    case 'Critically High':
      return 'critically_high';
    case 'High':
      return 'high';
    case 'Low':
      return 'low';
    case 'Normal':
      return 'normal';
    default:
      return 'normal';
  }
}

export function interpretBloodPressure(
  systolic: number | undefined,
  diastolic: number | undefined,
  concepts: { systolicBloodPressureUuid?: string; diastolicBloodPressureUuid?: string } | undefined,
  conceptMetadata: Array<ConceptMetadata> | undefined,
  systolicInterpretation?: ObservationInterpretation,
  diastolicInterpretation?: ObservationInterpretation,
): ObservationInterpretation {
  if (!conceptMetadata) {
    return 'normal';
  }

  // Use interpretation from FHIR Observation when available (preferred).
  // Fallback to calculation for backward compatibility: existing observations may not have
  // interpretation set if they were created before interpretation was added, or if reference
  // ranges weren't available at creation time.
  const systolicAssessment =
    systolicInterpretation ??
    (concepts?.systolicBloodPressureUuid
      ? assessValue(systolic, getReferenceRangesForConcept(concepts.systolicBloodPressureUuid, conceptMetadata))
      : 'normal');

  const diastolicAssessment =
    diastolicInterpretation ??
    (concepts?.diastolicBloodPressureUuid
      ? assessValue(diastolic, getReferenceRangesForConcept(concepts.diastolicBloodPressureUuid, conceptMetadata))
      : 'normal');

  if (systolicAssessment === 'critically_high' || diastolicAssessment === 'critically_high') {
    return 'critically_high';
  }

  if (systolicAssessment === 'critically_low' || diastolicAssessment === 'critically_low') {
    return 'critically_low';
  }

  if (systolicAssessment === 'high' || diastolicAssessment === 'high') {
    return 'high';
  }

  if (systolicAssessment === 'low' || diastolicAssessment === 'low') {
    return 'low';
  }

  return 'normal';
}

export function generatePlaceholder(value: string) {
  switch (value) {
    case 'BMI':
      return '';

    case 'Temperature':
    case 'Weight':
      return '--.-';

    case 'Height':
    case 'diastolic':
    case 'systolic':
    case 'Pulse':
      return '---';

    default:
      return '--';
  }
}

export function getReferenceRangesForConcept(
  conceptUuid: string | undefined | null,
  conceptMetadata: Array<ConceptMetadata> | undefined,
): ConceptMetadata | undefined {
  if (!conceptUuid || !conceptMetadata?.length) {
    return undefined;
  }

  return conceptMetadata?.find((metadata) => metadata.uuid === conceptUuid);
}

export function prepareObsForSubmission(
  formData: VitalsBiometricsFormData,
  dirtyFields: Record<string, boolean>,
  formContext: 'creating' | 'editing',
  initialFieldValuesMap: VitalsAndBiometricsFieldValuesMap,
  fieldToConceptMap: Record<string, string>,
): {
  toBeVoided: Array<OpenmrsResource>;
  newObs: Array<OpenmrsResource>;
} {
  return Object.entries(formData).reduce(
    (obsForSubmission, [field, newValue]) => {
      if (!fieldToConceptMap[`${field}Uuid`]) {
        console.error(`Missing concept mapping for field: ${field}`);
        return obsForSubmission;
      }
      if (formContext === 'editing' && initialFieldValuesMap.has(field) && dirtyFields[field]) {
        // void old obs
        const { obs } = initialFieldValuesMap.get(field);
        obsForSubmission.toBeVoided.push({
          uuid: obs.uuid,
          voided: true,
        });

        if (newValue != null && newValue !== '') {
          obsForSubmission.newObs.push({
            concept: fieldToConceptMap[`${field}Uuid`],
            value: newValue,
          });
        }
      } else if (dirtyFields[field] && newValue != null && newValue !== '') {
        // create new obs
        obsForSubmission.newObs.push({
          concept: fieldToConceptMap[`${field}Uuid`],
          value: newValue,
        });
      }

      return obsForSubmission;
    },
    {
      toBeVoided: [],
      newObs: [],
    },
  );
}

/**
 * Uses the patient's birthDate to calculate their age in years.
 * Returns null if birthDate is missing or invalid.
 */
export const getPatientAge = (patient: fhir.Patient): number | null => {
  if (!patient.birthDate) {
    return null;
  }

  const birthDate = dayjs(patient.birthDate);
  return birthDate.isValid() ? dayjs().diff(birthDate, 'years') : null;
};

/**
 * Determines whether BMI should be shown for the given patient,
 * based on the biometrics configuration and patient's age.
 */
export const shouldShowBmi = (patient: fhir.Patient, biometricsConfig: BiometricsConfigObject): boolean => {
  const minAge = biometricsConfig.bmiMinimumAge ?? 0;

  // If the minimum age is 0 or less, we always show BMI (No restriction)
  if (minAge <= 0) {
    return true;
  }

  const patientAge = getPatientAge(patient);

  // Fallback: If birthDate is missing/invalid, show BMI to be safe
  if (patientAge === null) {
    return true;
  }

  return patientAge >= minAge;
};
