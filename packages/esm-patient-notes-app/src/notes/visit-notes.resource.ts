import { useMemo } from 'react';
import useSWRImmutable from 'swr/immutable';
import useSWRInfinite from 'swr/infinite';
import {
  openmrsFetch,
  restBaseUrl,
  useAttachments,
  useConfig,
  useOpenmrsFetchAll,
  type FetchResponse,
} from '@openmrs/esm-framework';
import { getAttachmentBytesUrl } from '@openmrs/esm-patient-common-lib';
import { type ConfigObject } from '../config-schema';
import type { Concept, DiagnosisPayload, PatientNote, RESTPatientNote, VisitNotePayload } from '../types';

export interface SavedVisitNoteImage {
  id: string;
  src: string;
  description?: string;
  filename?: string;
}

/**
 * The images already recorded on a visit note's encounter. Nothing is fetched until an
 * encounter UUID is known, so the create form makes no request.
 */
export function useVisitNoteImages(patientUuid: string, encounterUuid?: string) {
  const { data, isLoading, error } = useAttachments(encounterUuid ? patientUuid : null, false, encounterUuid);

  const images = useMemo<Array<SavedVisitNoteImage>>(
    () =>
      data
        .filter((attachment) => attachment.bytesContentFamily === 'IMAGE')
        .map((attachment) => ({
          id: attachment.uuid,
          src: getAttachmentBytesUrl(attachment.uuid),
          description: attachment.comment,
          filename: attachment.filename,
        })),
    [data],
  );

  return { images, isLoading, error };
}

interface UseVisitNotes {
  visitNotes: Array<PatientNote> | null;
  error: Error;
  isLoading: boolean;
  isValidating?: boolean;
  mutateVisitNotes: () => void;
}

export function useVisitNotes(patientUuid: string): UseVisitNotes {
  const {
    visitNoteConfig: { encounterNoteTextConceptUuid, encounterTypeUuid },
  } = useConfig<ConfigObject>();

  const customRepresentation =
    'custom:(uuid,display,encounterDatetime,patient,obs,' +
    'encounterProviders:(uuid,display,' +
    'encounterRole:(uuid,display),' +
    'provider:(uuid,person:(uuid,display))),' +
    'diagnoses';
  const encountersApiUrl = `${restBaseUrl}/encounter?patient=${patientUuid}&encounterType=${encounterTypeUuid}&v=${customRepresentation}`;

  const { data, error, isLoading, isValidating, mutate } = useOpenmrsFetchAll<RESTPatientNote>(encountersApiUrl);

  const mapNoteProperties = (note: RESTPatientNote, index: number): PatientNote => ({
    id: `${index}`,
    diagnoses: note.diagnoses
      .filter((diagnosis) => !diagnosis.voided)
      .map((diagnosisData) => diagnosisData.display)
      .filter((val) => val)
      .join(', '),
    encounterDate: note.encounterDatetime,
    encounterNote: note.obs.find((observation) => observation.concept.uuid === encounterNoteTextConceptUuid)?.value,
    encounterNoteRecordedAt: note.obs.find((observation) => observation.concept.uuid === encounterNoteTextConceptUuid)
      ?.obsDatetime,
    encounterProvider: note?.encounterProviders[0]?.provider?.person?.display,
    encounterProviderRole: note?.encounterProviders[0]?.encounterRole?.display,
  });

  const formattedVisitNotes = data
    ?.map(mapNoteProperties)
    ?.sort((noteA, noteB) => new Date(noteB.encounterDate).getTime() - new Date(noteA.encounterDate).getTime());

  return {
    visitNotes: data ? formattedVisitNotes : null,
    error,
    isLoading,
    isValidating,
    mutateVisitNotes: mutate,
  };
}

export function fetchDiagnosisConceptsByName(searchTerm: string, diagnosisConceptClass: string) {
  const customRepresentation = 'custom:(uuid,display)';
  const url = `${restBaseUrl}/concept?name=${searchTerm}&searchType=fuzzy&class=${diagnosisConceptClass}&v=${customRepresentation}`;

  return openmrsFetch<Array<Concept>>(url).then(({ data }) => Promise.resolve(data['results']));
}

/**
 * Fetch classes for stored coded diagnoses in one cached request. Unresolved references
 * are omitted by the endpoint; return null so the form can retain its certainty action.
 */
export function useDiagnosisConceptClasses(conceptUuids: Array<string>) {
  const { data, error, isLoading } = useSWRImmutable<
    FetchResponse<Record<string, { conceptClass?: { uuid: string } }>>,
    Error
  >(
    conceptUuids.length > 0
      ? `${restBaseUrl}/conceptreferences?references=${conceptUuids.join(',')}&v=custom:(uuid,conceptClass:(uuid))`
      : null,
    openmrsFetch,
  );

  const conceptClassByUuid = useMemo<Record<string, string | null>>(
    () =>
      data?.data
        ? Object.fromEntries(conceptUuids.map((uuid) => [uuid, data.data[uuid]?.conceptClass?.uuid ?? null]))
        : {},
    [conceptUuids, data],
  );

  return { conceptClassByUuid, error, isLoading };
}

interface SavedVisitNote {
  uuid: string;
  obs?: Array<{ uuid: string; concept?: { uuid: string } }>;
}

const savedVisitNoteRepresentation = 'custom:(uuid,obs:(uuid,concept:(uuid)))';

export function saveVisitNote(abortController: AbortController, payload: VisitNotePayload) {
  return openmrsFetch<SavedVisitNote>(`${restBaseUrl}/encounter?v=${savedVisitNoteRepresentation}`, {
    headers: {
      'Content-Type': 'application/json',
    },
    method: 'POST',
    body: payload,
    signal: abortController.signal,
  });
}

export function updateVisitNote(abortController: AbortController, encounterUuid: string, payload: VisitNotePayload) {
  return openmrsFetch<SavedVisitNote>(`${restBaseUrl}/encounter/${encounterUuid}?v=${savedVisitNoteRepresentation}`, {
    headers: {
      'Content-Type': 'application/json',
    },
    method: 'POST',
    body: payload,
    signal: abortController.signal,
  });
}

export function savePatientDiagnosis(abortController: AbortController, payload: DiagnosisPayload) {
  return openmrsFetch<{ uuid: string }>(`${restBaseUrl}/patientdiagnoses`, {
    headers: {
      'Content-Type': 'application/json',
    },
    method: 'POST',
    body: payload,
    signal: abortController.signal,
  });
}

export function deletePatientDiagnosis(abortController: AbortController, diagnosisUuid: string) {
  return openmrsFetch(`${restBaseUrl}/patientdiagnoses/${diagnosisUuid}`, {
    method: 'DELETE',
    signal: abortController.signal,
  });
}

/** Void only the image obs. The attachment DELETE endpoint can also void its encounter. */
export function removeVisitNoteImage(imageUuid: string) {
  return openmrsFetch(`${restBaseUrl}/obs/${imageUuid}?reason=Removed%20from%20visit%20note`, { method: 'DELETE' });
}
