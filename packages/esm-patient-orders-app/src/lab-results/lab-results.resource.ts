import { useMemo } from 'react';
import useSWR from 'swr';
import { openmrsFetch, restBaseUrl, type FetchResponse, type OpenmrsResource } from '@openmrs/esm-framework';
import { type Order } from '@openmrs/esm-patient-common-lib';
import { type Encounter, type Observation } from '../types/encounter';
import { type OrderDiscontinuationPayload } from '../types/order';

const labEncounterRepresentation =
  'custom:(uuid,encounterDatetime,encounterType:(uuid,display),location:(uuid,name),patient:(uuid,display,person:(uuid,display,gender,age)),encounterProviders:(uuid,provider:(uuid,name)),obs:(uuid,obsDatetime,voided,groupMembers:(uuid,concept:(uuid,name:(uuid,name)),value:(uuid,display,name:(uuid,name),names:(uuid,conceptNameType,name)),interpretation),formFieldNamespace,formFieldPath,order:(uuid,display),concept:(uuid,name:(uuid,name)),value:(uuid,display,name:(uuid,name),names:(uuid,conceptNameType,name)),interpretation))';
const labConceptRepresentation =
  'custom:(uuid,display,name,datatype,set,answers,hiNormal,hiAbsolute,hiCritical,lowNormal,lowAbsolute,lowCritical,units,allowDecimal,' +
  'setMembers:(uuid,display,answers,datatype,hiNormal,hiAbsolute,hiCritical,lowNormal,lowAbsolute,lowCritical,units,allowDecimal,set,setMembers:(uuid)))';
const conceptObsRepresentation = 'custom:(uuid,display,obsDatetime,concept:(uuid,display),groupMembers,value)';

type NullableNumber = number | null | undefined;
export interface LabOrderConcept {
  uuid: string;
  display: string;
  name?: ConceptName;
  datatype: Datatype;
  set: boolean;
  version: string;
  retired: boolean;
  descriptions: Array<Description>;
  mappings?: Array<Mapping>;
  answers?: Array<OpenmrsResource>;
  setMembers?: Array<LabOrderConcept>;
  hiNormal?: NullableNumber;
  hiAbsolute?: NullableNumber;
  hiCritical?: NullableNumber;
  lowNormal?: NullableNumber;
  lowAbsolute?: NullableNumber;
  lowCritical?: NullableNumber;
  allowDecimal?: boolean | null;
  units?: string;
}

export interface ConceptName {
  display: string;
  uuid: string;
  name: string;
  locale: string;
  localePreferred: boolean;
  conceptNameType: string;
}

export interface Datatype {
  uuid: string;
  display: string;
  name: string;
  description: string;
  hl7Abbreviation: string;
  retired: boolean;
  resourceVersion: string;
}

export interface Description {
  display: string;
  uuid: string;
  description: string;
  locale: string;
  resourceVersion: string;
}

export interface Mapping {
  display: string;
  uuid: string;
  conceptReferenceTerm: OpenmrsResource;
  conceptMapType: OpenmrsResource;
  resourceVersion: string;
}

function getUrlForConcept(conceptUuid: string) {
  return `${restBaseUrl}/concept/${conceptUuid}?v=${labConceptRepresentation}`;
}

/**
 * This function fetches all the different levels of set members for a concept,
 * while fetching 2 levels of set members at one go.
 * @param conceptUuid - The UUID of the concept to fetch.
 * @returns The concept with all its set members and their set members.
 */
async function fetchAllSetMembers(conceptUuid: string): Promise<LabOrderConcept> {
  const conceptResponse = await openmrsFetch<LabOrderConcept>(getUrlForConcept(conceptUuid));
  let concept = conceptResponse.data;
  const secondLevelSetMembers = concept.set
    ? concept.setMembers
        .map((member) => (member.set ? member.setMembers.map((lowerMember) => lowerMember.uuid) : []))
        .flat()
    : [];
  if (secondLevelSetMembers.length > 0) {
    const concepts = await Promise.all(secondLevelSetMembers.map((uuid) => fetchAllSetMembers(uuid)));
    const uuidMap = concepts.reduce(
      (acc, c) => {
        acc[c.uuid] = c;
        return acc;
      },
      {} as Record<string, LabOrderConcept>,
    );
    concept.setMembers = concept.setMembers.map((member) => {
      if (member.set) {
        member.setMembers = member.setMembers.map((lowerMember) => uuidMap[lowerMember.uuid]);
      }
      return member;
    });
  }

  return concept;
}

export function useOrderConceptByUuid(uuid: string) {
  const apiUrl = `${restBaseUrl}/concept/${uuid}?v=${labConceptRepresentation}`;

  const { data, error, isLoading, isValidating, mutate } = useSWR<LabOrderConcept, Error>(uuid, fetchAllSetMembers);
  /**
   * We are fetching 2 levels of set members at one go.
   */

  const results = useMemo(
    () => ({
      concept: data,
      isLoading,
      error,
      isValidating,
      mutate,
    }),
    [data, error, isLoading, isValidating, mutate],
  );

  return results;
}

export function useOrderConceptsByUuids(uuids: Array<string>) {
  const { data, error, isLoading, isValidating, mutate } = useSWR<Array<LabOrderConcept>, Error>(
    uuids.length ? ['concepts', ...uuids] : null,
    () => Promise.all(uuids.map((uuid) => fetchAllSetMembers(uuid))),
  );

  const results = useMemo(
    () => ({
      concepts: data ?? [],
      isLoading,
      error,
      isValidating,
      mutate,
    }),
    [data, error, isLoading, isValidating, mutate],
  );

  return results;
}

export function useLabEncounter(encounterUuid: string) {
  const apiUrl = `${restBaseUrl}/encounter/${encounterUuid}?v=${labEncounterRepresentation}`;

  const { data, error, isLoading, isValidating, mutate } = useSWR<FetchResponse<Encounter>, Error>(
    apiUrl,
    openmrsFetch,
  );

  return {
    encounter: data?.data,
    isLoading,
    error: error,
    isValidating,
    mutate,
  };
}

export function useObservation(obsUuid: string) {
  const url = `${restBaseUrl}/obs/${obsUuid}?v=${conceptObsRepresentation}`;

  const { data, error, isLoading, isValidating, mutate } = useSWR<{ data: Observation }, Error>(
    obsUuid ? url : null,
    openmrsFetch,
  );
  return {
    data: data?.data,
    isLoading,
    error,
    isValidating,
    mutate,
  };
}

export function useObservations(obsUuids: Array<string>) {
  const fetchMultipleObservations = async (): Promise<Array<Observation>> => {
    const results = await Promise.all(
      obsUuids.map(async (uuid) => {
        const url = `${restBaseUrl}/obs/${uuid}?v=${conceptObsRepresentation}`;
        const res = await openmrsFetch(url);
        return res.data;
      }),
    );

    return results;
  };

  const { data, error, isLoading, isValidating, mutate } = useSWR<Observation[], Error>(
    obsUuids && obsUuids.length > 0 ? ['observations', ...obsUuids] : null,
    fetchMultipleObservations,
  );

  return {
    data: data ?? [],
    isLoading,
    error,
    isValidating,
    mutate,
  };
}

export function useCompletedLabResults(order: Order) {
  const {
    encounter,
    isLoading: isLoadingEncounter,
    mutate: mutateLabOrders,
    error: encounterError,
  } = useLabEncounter(order.encounter.uuid);
  const {
    data: observation,
    isLoading: isLoadingObs,
    error: isErrorObs,
    mutate: mutateObs,
  } = useObservation(encounter?.obs.find((obs) => obs?.concept?.uuid === order?.concept?.uuid)?.uuid ?? '');

  return {
    isLoading: isLoadingEncounter || isLoadingObs,
    completeLabResult: observation,
    mutate: () => {
      mutateLabOrders();
      mutateObs();
    },
    error: isErrorObs ?? encounterError,
  };
}

export function useCompletedLabResultsArray(order: Order) {
  const {
    encounter,
    isLoading: isLoadingEncounter,
    mutate: mutateLabOrders,
    error: encounterError,
  } = useLabEncounter(order.encounter.uuid);

  const obsUuids = encounter?.obs.filter((o) => o?.order?.uuid === order?.uuid).map((o) => o.uuid);

  const { data: observations, isLoading: isLoadingObs, error: errorObs, mutate: mutateObs } = useObservations(obsUuids);

  return {
    isLoading: isLoadingEncounter || isLoadingObs,
    completeLabResults: observations,
    mutate: () => {
      mutateLabOrders();
      mutateObs();
    },
    error: errorObs ?? encounterError,
  };
}

/**
 * Fetches the results currently saved for an order. Used right before saving so the decision to
 * create or update results reflects the backend, not data the form loaded earlier.
 */
export async function fetchSavedLabResults(order: Order, abortController: AbortController) {
  const { data: encounter } = await openmrsFetch<Encounter>(
    `${restBaseUrl}/encounter/${order.encounter.uuid}?v=${labEncounterRepresentation}`,
    { signal: abortController.signal },
  );

  return (encounter.obs ?? []).filter((obs) => obs.order?.uuid === order.uuid);
}

/**
 * Saves the results and discontinues the order in a single encounter request, so the backend
 * commits or rolls back both together, then marks the order as fulfilled.
 */
export async function updateOrderResult(
  orderUuid: string,
  encounterUuid: string,
  obsPayload: any,
  fulfillerPayload: any,
  orderPayload: OrderDiscontinuationPayload,
  abortController: AbortController,
) {
  await openmrsFetch(`${restBaseUrl}/encounter/${encounterUuid}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    signal: abortController.signal,
    body: { ...obsPayload, orders: [orderPayload] },
  });

  return updateOrderFulfillerDetails(orderUuid, fulfillerPayload, abortController);
}

/**
 * Completes an order whose results were saved by an earlier attempt that did not finish.
 * Discontinues the order only if it is still active, because the backend rejects stopping it twice.
 */
export async function completeOrderWithSavedResults(
  orderUuid: string,
  fulfillerPayload: any,
  orderPayload: OrderDiscontinuationPayload,
  abortController: AbortController,
) {
  const { data: savedOrder } = await openmrsFetch<Pick<Order, 'uuid' | 'dateStopped'>>(
    `${restBaseUrl}/order/${orderUuid}?v=custom:(uuid,dateStopped)`,
    { signal: abortController.signal },
  );

  if (!savedOrder.dateStopped) {
    await openmrsFetch(`${restBaseUrl}/order`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      signal: abortController.signal,
      body: orderPayload,
    });
  }

  return updateOrderFulfillerDetails(orderUuid, fulfillerPayload, abortController);
}

function updateOrderFulfillerDetails(orderUuid: string, fulfillerPayload: any, abortController: AbortController) {
  return openmrsFetch(`${restBaseUrl}/order/${orderUuid}/fulfillerdetails/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    signal: abortController.signal,
    body: fulfillerPayload,
  });
}

export function createObservationPayload(
  concept: LabOrderConcept,
  order: Order,
  values: Record<string, unknown>,
  status: string,
) {
  if (concept.set && concept.setMembers.length > 0) {
    const groupMembers = concept.setMembers
      .map((member) => createGroupMember(member, order, values, status))
      .filter((member) => member !== null && member.value !== null && member.value !== undefined);

    if (groupMembers.length === 0) {
      return { obs: [] };
    }

    return { obs: [createObservation(order, groupMembers, null, status)] };
  } else {
    const value = getValue(concept, values);
    if (value === null || value === undefined) {
      return { obs: [] };
    }
    return { obs: [createObservation(order, null, value, status)] };
  }
}

export function createCompositeObservationPayload(
  concepts: LabOrderConcept[],
  order: Order,
  values: Record<string, unknown>,
  status: string,
) {
  if (!concepts || concepts.length === 0) return { obs: [] };

  const allObs = concepts.flatMap((concept) => {
    if (concept.set && concept.setMembers.length > 0) {
      const groupMembers = concept.setMembers
        .map((member) => createGroupMember(member, order, values, status))
        .filter((member) => member !== null && member.value !== null && member.value !== undefined);

      if (groupMembers.length === 0) return [];

      return [createObservationByConcept(concept, order, groupMembers, null, status)];
    } else {
      const value = getValue(concept, values);
      if (value === null || value === undefined) return [];
      return [createObservationByConcept(concept, order, null, value, status)];
    }
  });

  return { obs: allObs };
}

export function updateObservation(observationUuid: string, payload: Record<string, any>) {
  return openmrsFetch(`${restBaseUrl}/obs/${observationUuid}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

/**
 * Creates an observation for a result the order has none for yet. The backend does not accept
 * `obsGroup` on this request, so a new member of a saved group is added through `updateObservation`
 * on the group instead.
 */
export function addObservation(payload: Record<string, any>) {
  return openmrsFetch(`${restBaseUrl}/obs`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
}

export type ResultSaveRequest = {
  /** The form fields the request saves, so they can be named if it fails */
  conceptUuids: Array<string>;
} & (
  | { action: 'update'; observationUuid: string; payload: Record<string, any> }
  /** Posts only the new members to the saved group, which appends them and keeps the existing ones */
  | { action: 'addMembers'; observationUuid: string; payload: Record<string, any> }
  | { action: 'create'; payload: Record<string, any> }
);

function findObservation(observations: Array<Observation>, conceptUuid: string): Observation | undefined {
  for (const obs of observations ?? []) {
    if (obs.concept?.uuid === conceptUuid) {
      return obs;
    }
    const member = findObservation(obs.groupMembers, conceptUuid);
    if (member) {
      return member;
    }
  }
}

function findParentSet(concepts: Array<LabOrderConcept>, conceptUuid: string): LabOrderConcept | undefined {
  for (const concept of concepts ?? []) {
    if (concept.setMembers?.some((member) => member.uuid === conceptUuid)) {
      return concept;
    }
    const parent = findParentSet(concept.setMembers, conceptUuid);
    if (parent) {
      return parent;
    }
  }
}

/**
 * Works out the requests that save the entered values over the results an order already has.
 * A value whose test has a saved observation updates it. A value without one, such as a panel member
 * left empty by an earlier save, is added to the saved result group of its panel, or created together
 * with a new group if the panel has none. New members of the same group go in a single request.
 *
 * Callers should send the `addMembers` requests after the others settle, so that a group is not saved
 * while one of its members is being updated.
 */
export function createResultSaveRequests(
  concepts: Array<LabOrderConcept>,
  savedResults: Array<Observation>,
  order: Order,
  values: Array<[string, unknown]>,
  status: string,
): Array<ResultSaveRequest> {
  const requests: Array<ResultSaveRequest> = [];
  const newMembersBySavedGroup = new Map<string, { group: Observation; values: Array<[string, unknown]> }>();
  const newMembersByMissingGroup = new Map<string, Array<[string, unknown]>>();
  const newObservation = (conceptUuid: string, value: unknown, obsDatetime: string) => ({
    person: order.patient.uuid,
    concept: conceptUuid,
    obsDatetime,
    order: order.uuid,
    value,
    status,
  });

  values.forEach(([conceptUuid, value]) => {
    const obs = findObservation(savedResults, conceptUuid);
    if (obs) {
      requests.push({ conceptUuids: [conceptUuid], action: 'update', observationUuid: obs.uuid, payload: { value } });
      return;
    }

    const parentSet = findParentSet(concepts, conceptUuid);
    if (!parentSet) {
      requests.push({
        conceptUuids: [conceptUuid],
        action: 'create',
        payload: {
          ...newObservation(conceptUuid, value, new Date().toISOString()),
          encounter: order.encounter.uuid,
        },
      });
      return;
    }

    const group = findObservation(savedResults, parentSet.uuid);
    if (group) {
      const newMembers = newMembersBySavedGroup.get(group.uuid) ?? { group, values: [] };
      newMembers.values.push([conceptUuid, value]);
      newMembersBySavedGroup.set(group.uuid, newMembers);
    } else {
      newMembersByMissingGroup.set(parentSet.uuid, [
        ...(newMembersByMissingGroup.get(parentSet.uuid) ?? []),
        [conceptUuid, value],
      ]);
    }
  });

  newMembersBySavedGroup.forEach(({ group, values: members }) => {
    const obsDatetime = group.obsDatetime ?? new Date().toISOString();
    requests.push({
      conceptUuids: members.map(([conceptUuid]) => conceptUuid),
      action: 'addMembers',
      observationUuid: group.uuid,
      payload: {
        groupMembers: members.map(([conceptUuid, value]) => newObservation(conceptUuid, value, obsDatetime)),
      },
    });
  });

  newMembersByMissingGroup.forEach((members, setUuid) => {
    const obsDatetime = new Date().toISOString();
    requests.push({
      conceptUuids: members.map(([conceptUuid]) => conceptUuid),
      action: 'create',
      payload: {
        person: order.patient.uuid,
        concept: setUuid,
        obsDatetime,
        encounter: order.encounter.uuid,
        order: order.uuid,
        status,
        groupMembers: members.map(([conceptUuid, value]) => newObservation(conceptUuid, value, obsDatetime)),
      },
    });
  });

  return requests;
}

function createGroupMember(member: LabOrderConcept, order: Order, values: Record<string, unknown>, status: string) {
  const value = getValue(member, values);
  if (value === null || value === undefined) {
    return null;
  }
  return {
    concept: { uuid: member.uuid },
    value: value,
    status: status,
    order: { uuid: order.uuid },
  };
}

function createObservation(order: Order, groupMembers = null, value = null, status: string) {
  return {
    concept: { uuid: order.concept.uuid },
    status: status,
    order: { uuid: order.uuid },
    ...(groupMembers && groupMembers.length > 0 && { groupMembers }),
    ...(value !== null && value !== undefined && { value }),
  };
}

function createObservationByConcept(
  concept: LabOrderConcept,
  order: Order,
  groupMembers = null,
  value = null,
  status: string,
) {
  return {
    concept: { uuid: concept.uuid },
    status: status,
    order: { uuid: order.uuid },
    ...(groupMembers && groupMembers.length > 0 && { groupMembers }),
    ...(value !== null && value !== undefined && { value }),
  };
}

function getValue(concept: LabOrderConcept, values: Record<string, unknown>) {
  const { datatype, uuid } = concept;
  const value = values[uuid];

  if (value === null || value === undefined) {
    return null;
  }

  // hl7Abbreviation is NM for Numeric and ST for Text
  if (['NM', 'ST'].includes(datatype.hl7Abbreviation)) {
    return value;
  }
  // hl7Abbreviation is CWE for Coded with exceptions datatype
  if (datatype.hl7Abbreviation === 'CWE') {
    return { uuid: value };
  }

  return null;
}

export const isCoded = (concept: LabOrderConcept) => concept.datatype?.display === 'Coded';
export const isNumeric = (concept: LabOrderConcept) => concept.datatype?.display === 'Numeric';
export const isPanel = (concept: LabOrderConcept) => concept.setMembers?.length > 0;
export const isText = (concept: LabOrderConcept) => concept.datatype?.display === 'Text';
