import { useMemo } from 'react';
import useSWR from 'swr';
import useSWRImmutable from 'swr/immutable';
import dayjs from 'dayjs';
import { fhirBaseUrl, openmrsFetch, restBaseUrl, useConfig, useFhirFetchAll, type Visit } from '@openmrs/esm-framework';
import { usePatientOrders } from '@openmrs/esm-patient-common-lib';
import { type ChartConfig } from '../config-schema';

// The requests below use the same URLs (SWR keys) as the widgets and apps that
// own this data, so SWR shares their cached responses, and the cache refreshes
// those apps trigger after an edit also refresh this card.

interface FhirBundle<T> {
  total?: number;
  entry?: Array<{ resource: T }>;
}

interface FhirCodeableConcept {
  text?: string;
  coding?: Array<{ code?: string; display?: string; system?: string }>;
}

interface FhirCondition {
  id: string;
  code?: FhirCodeableConcept;
  clinicalStatus?: FhirCodeableConcept;
  onsetDateTime?: string;
}

interface FhirAllergy {
  id: string;
  code?: FhirCodeableConcept;
  criticality?: string;
  clinicalStatus?: FhirCodeableConcept;
}

export interface SummaryItem {
  id: string;
  display: string;
}

export interface Appointment {
  uuid: string;
  /** epoch milliseconds, as the appointments module returns it */
  startDateTime: number | string;
  service?: { name?: string };
  status?: string;
}

interface Encounter {
  uuid: string;
  encounterDatetime: string;
}

/** Appointment statuses that mean the patient is still expected to come. */
const upcomingAppointmentStatuses = ['Scheduled', 'CheckedIn'];

/** Fulfiller statuses that mean the lab will not act on the order any more. */
const closedFulfillerStatuses = ['COMPLETED', 'DECLINED', 'EXCEPTION'];

const conceptText = (concept?: FhirCodeableConcept) => concept?.text ?? concept?.coding?.[0]?.display ?? '';

export function useLastVisit(patientUuid: string) {
  // The visit endpoint returns a patient's visits newest first.
  const url = patientUuid
    ? `${restBaseUrl}/visit?patient=${patientUuid}&v=custom:(uuid,startDatetime,stopDatetime,visitType:(display))&limit=1`
    : null;
  const { data, error, isLoading } = useSWR<{ data: { results: Array<Visit> } }, Error>(url, openmrsFetch);
  return { lastVisit: data?.data?.results?.[0] ?? null, error, isLoading };
}

/**
 * The patient's next appointment that is still going ahead, counting today's.
 * The appointments module is optional: without it the request fails, the
 * card says the information is not available, and it is not retried.
 */
export function useNextAppointment(patientUuid: string) {
  const startOfToday = useMemo(() => dayjs().startOf('day'), []);
  const startDate = startOfToday.format('YYYY-MM-DDTHH:mm:ss.SSSZZ');
  const url = `${restBaseUrl}/appointments/search`;
  const { data, error, isLoading } = useSWR<{ data: Array<Appointment> }, Error>(
    // The appointments app refreshes every key starting with /appointment after a change.
    patientUuid ? [url, patientUuid, startDate] : null,
    () =>
      openmrsFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: { patientUuid, startDate },
      }),
    { shouldRetryOnError: false },
  );

  const nextAppointment = useMemo(
    () =>
      (data?.data ?? [])
        .filter((appointment) => upcomingAppointmentStatuses.includes(appointment.status))
        .filter((appointment) => !dayjs(appointment.startDateTime).isBefore(startOfToday))
        .sort((a, b) => dayjs(a.startDateTime).valueOf() - dayjs(b.startDateTime).valueOf())[0] ?? null,
    [data, startOfToday],
  );

  return { nextAppointment, error, isLoading };
}

/** Active conditions, most recent onset first, as the conditions widget orders them. */
export function useActiveConditions(patientUuid: string) {
  const category = 'http://terminology.hl7.org/CodeSystem/condition-category|problem-list-item';
  const url = patientUuid ? `${fhirBaseUrl}/Condition?patient=${patientUuid}&category=${category}&_count=100` : null;
  const { data, error, isLoading } = useSWR<{ data: FhirBundle<FhirCondition> }, Error>(url, openmrsFetch);

  const conditions: Array<SummaryItem> | null = useMemo(
    () =>
      data
        ? (data.data?.entry ?? [])
            .map((entry) => entry.resource)
            .filter((condition) => condition?.clinicalStatus?.coding?.[0]?.code === 'active')
            .sort((a, b) => (b.onsetDateTime ?? '').localeCompare(a.onsetDateTime ?? ''))
            .map((condition) => ({ id: condition.id, display: conceptText(condition.code) }))
        : null,
    [data],
  );

  return { conditions, error, isLoading };
}

/** Allergies that are not inactive, severe ones first so they are never hidden behind "+N more". */
export function useAllergyList(patientUuid: string) {
  const { data, error, isLoading } = useFhirFetchAll<FhirAllergy>(
    patientUuid ? `${fhirBaseUrl}/AllergyIntolerance?patient=${patientUuid}` : null,
  );

  const allergies: Array<SummaryItem & { severe: boolean }> | null = useMemo(
    () =>
      data
        ? data
            .filter(Boolean)
            .filter((allergy) => allergy.clinicalStatus?.coding?.[0]?.code !== 'inactive')
            .map((allergy) => ({
              id: allergy.id,
              display: conceptText(allergy.code),
              // FHIR2 maps a severe reaction to high criticality
              severe: allergy.criticality === 'high',
            }))
            .sort((a, b) => Number(b.severe) - Number(a.severe))
        : null,
    [data],
  );

  // useFhirFetchAll keeps loading when a later page fails, so report the error instead.
  return { allergies, error, isLoading: isLoading && !error };
}

export function useOutstandingLabOrders(patientUuid: string) {
  const { patientSummaryAtAGlance } = useConfig<ChartConfig>();
  const { labOrderTypeUuid } = patientSummaryAtAGlance;
  const { data, error, isLoading } = usePatientOrders(patientUuid, 'ACTIVE', labOrderTypeUuid);

  const labOrders: Array<SummaryItem> | null = useMemo(
    () =>
      data
        ? data
            // Without a date range the order endpoint ignores the order type it is sent,
            // so it also returns drug orders: keep only lab orders here.
            .filter((order) => order.orderType?.uuid === labOrderTypeUuid)
            .filter((order) => !closedFulfillerStatuses.includes(order.fulfillerStatus))
            .map((order) => ({ id: order.uuid, display: order.concept?.display ?? order.display }))
        : null,
    [data, labOrderTypeUuid],
  );

  return { labOrders, error, isLoading };
}

export function useRecentAdmissions(patientUuid: string) {
  const { patientSummaryAtAGlance } = useConfig<ChartConfig>();
  const { admissionEncounterTypeUuid, recentAdmissionsMonths } = patientSummaryAtAGlance;
  const fromDate = useMemo(
    () => dayjs().subtract(recentAdmissionsMonths, 'month').format('YYYY-MM-DD'),
    [recentAdmissionsMonths],
  );

  // The encounter search returns nothing for an unknown encounter type, which would read as
  // "no admissions" on a server without it, so check that the type exists first.
  const {
    data: encounterType,
    error: encounterTypeError,
    isLoading: isLoadingEncounterType,
  } = useSWRImmutable<unknown, Error>(
    patientUuid ? `${restBaseUrl}/encountertype/${admissionEncounterTypeUuid}?v=custom:(uuid)` : null,
    openmrsFetch,
    { shouldRetryOnError: false },
  );

  const url =
    patientUuid && encounterType
      ? `${restBaseUrl}/encounter?patient=${patientUuid}&encounterType=${admissionEncounterTypeUuid}&fromdate=${fromDate}&v=custom:(uuid,encounterDatetime)`
      : null;
  const { data, error, isLoading } = useSWR<{ data: { results: Array<Encounter> } }, Error>(url, openmrsFetch);

  const admissions = useMemo(
    () =>
      data
        ? [...(data.data?.results ?? [])].sort(
            (a, b) => new Date(b.encounterDatetime).getTime() - new Date(a.encounterDatetime).getTime(),
          )
        : null,
    [data],
  );

  return {
    admissions,
    error: encounterTypeError ?? error,
    isLoading: isLoadingEncounterType || isLoading,
  };
}
