import { useCallback, useEffect, useState } from 'react';
import { openmrsFetch, restBaseUrl, useOpenmrsFetchAll } from '@openmrs/esm-framework';

export interface FlagFetchResponse {
  uuid: string;
  message: string;
  voided: boolean;
  flag: { uuid: string; display: string };
  patient: { uuid: string; display: string };
  tags: Array<{ uuid: string; display: string }>;
  auditInfo: { dateCreated: string };
}

export interface FlagDefinition {
  uuid: string;
  display: string;
  priority: { uuid: string; name: string; rank: number };
  tags: Array<{ uuid: string; display: string }>;
}

export interface FlagWithPriority extends FlagFetchResponse {
  flagDefinition?: FlagDefinition;
}

/**
 * React hook that takes in a patient uuid and returns
 * patient flags for that patient together with helper objects
 * @param patientUuid Unique patient identifier
 * @returns An array of patient identifiers with priority information
 */
export function usePatientFlags(patientUuid: string) {
  const patientFlagsUrl = `${restBaseUrl}/patientflags/patientflag?patient=${patientUuid}&v=full`;

  // Both endpoints return their results in pages, 50 at a time by default. A flag whose definition
  // is on a later page would lose its priority, and a high-risk flag would not count as one.
  const {
    data: patientFlagsData,
    error: patientFlagsError,
    isLoading: isLoadingPatientFlags,
    mutate,
  } = useOpenmrsFetchAll<FlagFetchResponse>(patientUuid ? patientFlagsUrl : null);

  const patientFlags = patientFlagsData ?? [];
  const flagDefinitionsUrl = patientFlags.length > 0 ? `${restBaseUrl}/patientflags/flag?v=full` : null;

  const {
    data: flagDefinitionsData,
    error: flagDefinitionsError,
    isLoading: isLoadingFlagDefinitions,
  } = useOpenmrsFetchAll<FlagDefinition>(flagDefinitionsUrl);

  const flagDefinitions = flagDefinitionsData ?? [];

  // Merge patient flags with flag definitions to get priority information
  const flagsWithPriority: FlagWithPriority[] = patientFlags.map((pf) => {
    const flagDefinition = flagDefinitions.find((f) => f.uuid === pf.flag.uuid);
    if (!flagDefinition) {
      console.warn(`Flag definition not found for flag ${pf.flag.display}. Tag will be missing priority information.`);
      return pf;
    }
    return {
      ...pf,
      flagDefinition,
    };
  });

  const error = patientFlagsError || flagDefinitionsError;

  const result = {
    flags: flagsWithPriority,
    error,
    // useOpenmrsFetchAll stays "loading" when a later page fails, because it still has a page left to fetch.
    isLoading: (isLoadingPatientFlags || isLoadingFlagDefinitions) && !error,
    isValidating: false,
    mutate,
  };

  return result;
}

export function useCurrentPath(): string {
  const [path, setPath] = useState(window.location.pathname);

  const listenToRoutingEvent = useCallback(
    (e) => {
      const winPath = e.detail.newUrl;
      setPath(winPath);
    },
    [setPath],
  );

  useEffect(() => {
    window.addEventListener('single-spa:routing-event', listenToRoutingEvent);
    return () => {
      window.removeEventListener('single-spa:routing-event', listenToRoutingEvent);
    };
  }, [listenToRoutingEvent]);

  return path;
}

export function enablePatientFlag(flagUuid: string) {
  const controller = new AbortController();
  const url = `${restBaseUrl}/patientflags/patientflag/${flagUuid}`;

  return openmrsFetch(url, {
    headers: {
      'Content-Type': 'application/json',
    },
    method: 'POST',
    // The REST module only unvoids a record when `deleted` is the string 'false' and is the only property.
    // Sending `{ voided: false }` goes through a regular update, which the patient flag resource rejects.
    body: { deleted: 'false' },
    signal: controller.signal,
  });
}

export function disablePatientFlag(flagUuid: string) {
  const controller = new AbortController();
  const url = `${restBaseUrl}/patientflags/patientflag/${flagUuid}`;

  return openmrsFetch(url, {
    headers: {
      'Content-Type': 'application/json',
    },
    method: 'DELETE',
    signal: controller.signal,
  });
}
