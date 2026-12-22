import { useEffect, useMemo, useState } from 'react';
import useSWR from 'swr';
import dayjs from 'dayjs';
import {
  fhirBaseUrl,
  openmrsFetch,
  restBaseUrl,
  useConfig,
  useEmrConfiguration,
  useFhirFetchAll,
  useOpenmrsFetchAll,
  type Visit,
} from '@openmrs/esm-framework';
import { type ChartConfig } from '../config-schema';

// Conditions and allergies use the same requests as their widgets, so the card shares their
// cached responses. Visits, appointments and orders use URLs that the owning apps' refreshes
// match (/visit?patient=, /appointment…, /order?patient=), so edits there update the card.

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
  verificationStatus?: FhirCodeableConcept;
}

export interface SummaryItem {
  id: string;
  display: string;
}

interface Appointment {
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

interface LabOrder {
  uuid: string;
  display?: string;
  concept?: { display?: string };
  fulfillerStatus?: string | null;
}

/** Appointment statuses that mean the patient is still expected to come. */
const upcomingAppointmentStatuses = ['Scheduled', 'CheckedIn'];

/** Fulfiller statuses that mean the lab will not act on the order any more. */
const closedFulfillerStatuses = ['COMPLETED', 'DECLINED', 'EXCEPTION'];

const conceptText = (concept?: FhirCodeableConcept) => concept?.text ?? concept?.coding?.[0]?.display ?? '';

/**
 * The start of the current day. It moves on at midnight, so a chart left open overnight
 * does not keep using yesterday's date. Hooks that put it in their request key refetch then.
 */
function useStartOfToday() {
  const [startOfToday, setStartOfToday] = useState(() => dayjs().startOf('day'));

  useEffect(() => {
    const update = () => {
      const now = dayjs().startOf('day');
      if (!now.isSame(startOfToday)) {
        setStartOfToday(now);
      }
    };
    // A timer can fire late after the computer sleeps, so also check when the window regains focus.
    const timer = setTimeout(update, Math.max(startOfToday.add(1, 'day').diff(dayjs()), 0) + 1000);
    window.addEventListener('focus', update);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', update);
    };
  }, [startOfToday]);

  return startOfToday;
}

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
  const startOfToday = useStartOfToday();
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
            .filter((condition) => condition.display)
        : null,
    [data],
  );

  return { conditions, error, isLoading };
}

/**
 * Active allergies, severe ones first so they are never hidden behind "+N more". Inactive and
 * resolved allergies are left out, and so are records marked entered-in-error or refuted. A record
 * without a clinical status counts as active (FHIR only allows that for entered-in-error ones,
 * which are already left out).
 */
export function useAllergyList(patientUuid: string) {
  const { data, error, isLoading } = useFhirFetchAll<FhirAllergy>(
    patientUuid ? `${fhirBaseUrl}/AllergyIntolerance?patient=${patientUuid}` : null,
  );

  const allergies: Array<SummaryItem & { severe: boolean }> | null = useMemo(
    () =>
      data
        ? data
            .filter(Boolean)
            .filter((allergy) => (allergy.clinicalStatus?.coding?.[0]?.code ?? 'active') === 'active')
            .filter(
              (allergy) => !['entered-in-error', 'refuted'].includes(allergy.verificationStatus?.coding?.[0]?.code),
            )
            .map((allergy) => ({
              id: allergy.id,
              display: conceptText(allergy.code),
              // FHIR2 maps a severe reaction to high criticality
              severe: allergy.criticality === 'high',
            }))
            .filter((allergy) => allergy.display)
            .sort((a, b) => Number(b.severe) - Number(a.severe))
        : null,
    [data],
  );

  return { allergies, error, isLoading };
}

/**
 * Active lab orders the lab may still act on, newest first, in every care setting (inpatient as
 * well as outpatient), following every page of results.
 */
export function useOutstandingLabOrders(patientUuid: string) {
  const { patientSummaryAtAGlance } = useConfig<ChartConfig>();
  const { labOrderTypeUuid } = patientSummaryAtAGlance;
  // The status search reads `orderType` (it ignores `orderTypes`) and already leaves out
  // discontinuation orders. Like the medications list, this uses useOpenmrsFetchAll on a URL
  // starting with /order?patient=, which the order basket refreshes after an order change.
  const url = patientUuid
    ? `${restBaseUrl}/order?patient=${patientUuid}&status=ACTIVE&orderType=${labOrderTypeUuid}&sort=desc&v=custom:(uuid,display,concept:(display),fulfillerStatus)`
    : null;
  const { data, error, isLoading } = useOpenmrsFetchAll<LabOrder>(url);

  const labOrders: Array<SummaryItem> | null = useMemo(
    () =>
      data
        ? data
            .filter((order) => !closedFulfillerStatuses.includes(order.fulfillerStatus))
            .map((order) => ({ id: order.uuid, display: order.concept?.display ?? order.display }))
        : null,
    [data],
  );

  return { labOrders, error, isLoading };
}

/**
 * How many admissions the patient had in the configured period, and the most recent one. The
 * admission encounter type comes from the EMR API configuration, as in the ward app.
 */
export function useRecentAdmissions(patientUuid: string) {
  const { patientSummaryAtAGlance } = useConfig<ChartConfig>();
  const { recentAdmissionsMonths } = patientSummaryAtAGlance;
  const startOfToday = useStartOfToday();
  const fromDate = startOfToday.subtract(recentAdmissionsMonths, 'month').format('YYYY-MM-DD');

  const { emrConfiguration, isLoadingEmrConfiguration, errorFetchingEmrConfiguration } = useEmrConfiguration();
  const admissionEncounterTypeUuid = emrConfiguration?.admissionEncounterType?.uuid;
  // Without an admission encounter type there is nothing to search for; saying "none" would be wrong.
  const configurationError =
    errorFetchingEmrConfiguration ??
    (emrConfiguration && !admissionEncounterTypeUuid ? new Error('No admission encounter type is configured') : null);

  // One request answers both questions: the server counts every match (totalCount) and,
  // sorted newest first, returns the most recent one.
  const url =
    patientUuid && admissionEncounterTypeUuid
      ? `${restBaseUrl}/encounter?patient=${patientUuid}&encounterType=${admissionEncounterTypeUuid}&fromdate=${fromDate}&order=desc&limit=1&totalCount=true&v=custom:(uuid,encounterDatetime)`
      : null;
  const { data, error, isLoading } = useSWR<{ data: { results: Array<Encounter>; totalCount?: number } }, Error>(
    url,
    openmrsFetch,
  );

  const admissions = data
    ? {
        count: data.data?.totalCount ?? data.data?.results?.length ?? 0,
        latest: data.data?.results?.[0]?.encounterDatetime ?? null,
      }
    : null;

  return {
    admissions,
    error: configurationError ?? error,
    isLoading: isLoadingEmrConfiguration || isLoading,
  };
}
