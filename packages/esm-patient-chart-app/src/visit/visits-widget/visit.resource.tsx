import {
  formatTime,
  openmrsFetch,
  parseDate,
  restBaseUrl,
  type OpenmrsResource,
  type Visit,
  useOpenmrsInfinite,
  useOpenmrsPagination,
} from '@openmrs/esm-framework';

const customRepresentation =
  'custom:(uuid,location,encounters:(uuid,diagnoses:(uuid,display,rank,diagnosis,certainty,voided),form:(uuid,display,name,description,encounterType,version,resources:(uuid,display,name,valueReference)),encounterDatetime,orders:full,obs:(uuid,concept:(uuid,display,conceptClass:(uuid,display)),display,groupMembers:(uuid,concept:(uuid,display),value:(uuid,display),display,valueComplex,comment),value,valueComplex,comment,obsDatetime),encounterType:(uuid,display,viewPrivilege,editPrivilege),encounterProviders:(uuid,display,encounterRole:(uuid,display),provider:(uuid,person:(uuid,display)))),visitType:(uuid,name,display),startDatetime,stopDatetime,patient,attributes:(attributeType:ref,display,uuid,value)';

export function useInfiniteVisits(
  patientUuid: string,
  params: Record<string, number | string> = {},
  rep: string = customRepresentation,
) {
  const url = new URL(
    `${window.openmrsBase}/${restBaseUrl}/visit?patient=${patientUuid}&v=${rep}`,
    window.location.toString(),
  );
  for (const key in params) {
    url.searchParams.set(key, '' + params[key]);
  }

  const { data, mutate, ...rest } = useOpenmrsInfinite<Visit>(patientUuid ? url : null);

  return { visits: data, mutate, ...rest };
}

export function usePaginatedVisits(
  patientUuid: string,
  pageSize: number,
  params: Record<string, number | string> = {},
) {
  const url = new URL(
    `${window.openmrsBase}/${restBaseUrl}/visit?patient=${patientUuid}&v=${customRepresentation}`,
    window.location.toString(),
  );
  for (const key in params) {
    url.searchParams.set(key, '' + params[key]);
  }

  const ret = useOpenmrsPagination<Visit>(url, pageSize);

  return ret;
}

export function deleteVisit(visitUuid: string) {
  return openmrsFetch(`${restBaseUrl}/visit/${visitUuid}`, {
    method: 'DELETE',
  });
}

export function restoreVisit(visitUuid: string) {
  return openmrsFetch<Visit>(`${restBaseUrl}/visit/${visitUuid}`, {
    headers: {
      'content-type': 'application/json',
    },
    method: 'POST',
    body: { voided: false },
  });
}

export interface Order {
  uuid: string;
  action?: string | null;
  autoExpireDate?: Date | null;
  dateActivated: string;
  dateStopped?: Date | null;
  fulfillerStatus?: string | null;
  dose: number;
  dosingInstructions: string | null;
  dosingType?: 'org.openmrs.FreeTextDosingInstructions' | 'org.openmrs.SimpleDosingInstructions';
  doseUnits: {
    uuid: string;
    display: string;
  };
  drug: {
    uuid: string;
    name: string;
    strength: string;
    display: string;
  };
  duration: number;
  durationUnits: {
    uuid: string;
    display: string;
  };
  frequency: {
    uuid: string;
    display: string;
  };
  numRefills: number;
  orderNumber: string;
  orderReason: string | null;
  orderReasonNonCoded: string | null;
  orderer: OpenmrsResource;
  orderType: {
    uuid: string;
    display: string;
  };
  route: {
    uuid: string;
    display: string;
  };
  quantity: number;
  quantityUnits: OpenmrsResource;
}

export interface Note {
  concept: OpenmrsResource;
  note: string;
  provider: {
    name: string;
    role: string;
  };
  time: string;
}

export interface OrderItem {
  order: Order;
  provider: {
    name: string;
    role: string;
  };
}

export interface Diagnosis {
  certainty: string;
  display: string;
  encounter: OpenmrsResource;
  links: Array<any>;
  patient: OpenmrsResource;
  rank: number;
  resourceVersion: string;
  uuid: string;
  voided: boolean;
  diagnosis: {
    coded: {
      display: string;
    };
  };
}

/**
 * Extracts clinical notes from a visit's encounters matching the configured note concept UUIDs.
 */
export function extractVisitNotes(visit: Visit | undefined, notesConceptUuids: Array<string> = []): Array<Note> {
  const notes: Array<Note> = [];

  visit?.encounters?.forEach((enc) => {
    enc.obs?.forEach((obs) => {
      if (obs.concept?.uuid && notesConceptUuids.includes(obs.concept.uuid)) {
        const primaryProvider = enc.encounterProviders?.[0];
        notes.push({
          note: obs.value as string,
          provider: {
            name: primaryProvider?.provider?.person?.display ?? '',
            role: primaryProvider?.encounterRole?.display ?? '',
          },
          time: enc.encounterDatetime ? formatTime(parseDate(enc.encounterDatetime)) : '',
          concept: obs.concept as OpenmrsResource,
        });
      }
    });
  });

  return notes;
}

/**
 * Extracts orders from a visit's encounters sorted newest-first by activation date.
 */
export function extractVisitMedications(visit: Visit | undefined): Array<OrderItem> {
  const medications: Array<OrderItem> = [];

  visit?.encounters?.forEach((enc) => {
    if (enc.orders) {
      const primaryProvider = enc.encounterProviders?.[0];
      medications.push(
        ...enc.orders.map((order: Order) => ({
          order,
          provider: {
            name: primaryProvider?.provider?.person?.display ?? '',
            role: primaryProvider?.encounterRole?.display ?? '',
          },
        })),
      );
    }
  });

  // Sort medications by dateActivated DESC (newest first) to align with backend ordering
  medications.sort((a, b) => new Date(b.order.dateActivated).getTime() - new Date(a.order.dateActivated).getTime());

  return medications;
}
