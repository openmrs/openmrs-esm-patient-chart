import { vi, describe, expect, test, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { type FetchResponse, openmrsFetch, restBaseUrl } from '@openmrs/esm-framework';
import {
  completeOrderWithSavedResults,
  createResultSaveRequests,
  type LabOrderConcept,
  fetchSavedLabResults,
  updateOrderResult,
  useCompletedLabResultsArray,
} from './lab-results.resource';
import { type Order } from '@openmrs/esm-patient-common-lib';
import { type Observation } from '../types/encounter';
import { type OrderDiscontinuationPayload } from '../types/order';

const mockOpenmrsFetch = vi.mocked(openmrsFetch);

const obsPayload = {
  obs: [{ concept: { uuid: 'concept-uuid' }, order: { uuid: 'order-uuid' }, status: 'FINAL', value: 12.5 }],
};
const fulfillerPayload = { fulfillerStatus: 'COMPLETED', fulfillerComment: 'Test Results Entered' };
const orderPayload = {
  previousOrder: 'order-uuid',
  type: 'testorder',
  action: 'DISCONTINUE',
  careSetting: 'care-setting-uuid',
  encounter: 'encounter-uuid',
  patient: 'patient-uuid',
  concept: 'concept-uuid',
  orderer: { uuid: 'orderer-uuid', display: 'Orderer', person: { display: 'Orderer' } },
} satisfies OrderDiscontinuationPayload;

const requestedUrls = () => mockOpenmrsFetch.mock.calls.map(([url]) => url);

describe('updateOrderResult', () => {
  beforeEach(() => {
    mockOpenmrsFetch.mockResolvedValue({ data: {} } as FetchResponse);
  });

  test('saves the results and discontinues the order in one encounter request, then marks the order as fulfilled', async () => {
    await updateOrderResult(
      'order-uuid',
      'encounter-uuid',
      obsPayload,
      fulfillerPayload,
      orderPayload,
      new AbortController(),
    );

    expect(requestedUrls()).toEqual([
      `${restBaseUrl}/encounter/encounter-uuid`,
      `${restBaseUrl}/order/order-uuid/fulfillerdetails/`,
    ]);
    expect(mockOpenmrsFetch.mock.calls[0][1]).toEqual(
      expect.objectContaining({ method: 'POST', body: { ...obsPayload, orders: [orderPayload] } }),
    );
    expect(mockOpenmrsFetch.mock.calls[1][1]).toEqual(
      expect.objectContaining({ method: 'POST', body: fulfillerPayload }),
    );
  });

  test('does not mark the order as fulfilled when saving the results fails', async () => {
    mockOpenmrsFetch.mockRejectedValueOnce(new Error('Internal Server Error'));

    await expect(
      updateOrderResult(
        'order-uuid',
        'encounter-uuid',
        obsPayload,
        fulfillerPayload,
        orderPayload,
        new AbortController(),
      ),
    ).rejects.toThrow('Internal Server Error');

    expect(requestedUrls()).toEqual([`${restBaseUrl}/encounter/encounter-uuid`]);
  });
});

describe('completeOrderWithSavedResults', () => {
  const mockSavedOrder = (dateStopped: string | null) => {
    mockOpenmrsFetch.mockImplementation((url) =>
      Promise.resolve({
        data: url.startsWith(`${restBaseUrl}/order/order-uuid?`) ? { uuid: 'order-uuid', dateStopped } : {},
      } as FetchResponse),
    );
  };

  test('discontinues the order and marks it as fulfilled when the order is still active', async () => {
    mockSavedOrder(null);

    await completeOrderWithSavedResults('order-uuid', fulfillerPayload, orderPayload, new AbortController());

    expect(requestedUrls()).toEqual([
      `${restBaseUrl}/order/order-uuid?v=custom:(uuid,dateStopped)`,
      `${restBaseUrl}/order`,
      `${restBaseUrl}/order/order-uuid/fulfillerdetails/`,
    ]);
    expect(mockOpenmrsFetch.mock.calls[1][1]).toEqual(expect.objectContaining({ method: 'POST', body: orderPayload }));
  });

  test('only marks the order as fulfilled when the order was already discontinued', async () => {
    mockSavedOrder('2026-09-23T19:50:15.000+0000');

    await completeOrderWithSavedResults('order-uuid', fulfillerPayload, orderPayload, new AbortController());

    expect(requestedUrls()).toEqual([
      `${restBaseUrl}/order/order-uuid?v=custom:(uuid,dateStopped)`,
      `${restBaseUrl}/order/order-uuid/fulfillerdetails/`,
    ]);
  });
});

describe('fetchSavedLabResults', () => {
  test('returns only the results linked to the order', async () => {
    mockOpenmrsFetch.mockResolvedValue({
      data: {
        obs: [
          { uuid: 'result-uuid', order: { uuid: 'order-uuid' } },
          { uuid: 'other-order-result-uuid', order: { uuid: 'other-order-uuid' } },
          { uuid: 'unlinked-obs-uuid', order: null },
        ],
      },
    } as FetchResponse);

    const savedResults = await fetchSavedLabResults(
      { uuid: 'order-uuid', encounter: { uuid: 'encounter-uuid' } } as Order,
      new AbortController(),
    );

    expect(savedResults.map(({ uuid }) => uuid)).toEqual(['result-uuid']);
    expect(mockOpenmrsFetch.mock.calls[0][0]).toMatch(new RegExp(`^${restBaseUrl}/encounter/encounter-uuid\\?v=`));
  });
});

describe('useCompletedLabResultsArray', () => {
  test('skips observations in the encounter that are not linked to an order', async () => {
    mockOpenmrsFetch.mockImplementation((url: string) => {
      if (url.includes('/encounter/mixed-encounter-uuid')) {
        return Promise.resolve({
          data: {
            uuid: 'mixed-encounter-uuid',
            obs: [
              { uuid: 'result-obs-uuid', order: { uuid: 'lab-order-uuid' } },
              { uuid: 'other-obs-uuid', order: null },
            ],
          },
        } as unknown as FetchResponse);
      }
      return Promise.resolve({ data: { uuid: url.split('/obs/')[1]?.split('?')[0] } } as unknown as FetchResponse);
    });
    const order = { uuid: 'lab-order-uuid', encounter: { uuid: 'mixed-encounter-uuid' } } as unknown as Order;

    const { result } = renderHook(() => useCompletedLabResultsArray(order));

    await waitFor(() => expect(result.current.completeLabResults).toEqual([{ uuid: 'result-obs-uuid' }]));
    expect(requestedUrls()).not.toContainEqual(expect.stringContaining('/obs/other-obs-uuid'));
  });
});

describe('createResultSaveRequests', () => {
  const order = {
    uuid: 'order-uuid',
    patient: { uuid: 'patient-uuid' },
    encounter: { uuid: 'encounter-uuid' },
    concept: { uuid: 'panel-uuid' },
  } as Order;
  const panel = {
    uuid: 'panel-uuid',
    set: true,
    setMembers: [
      { uuid: 'first-member-uuid', setMembers: [] },
      { uuid: 'second-member-uuid', setMembers: [] },
      { uuid: 'third-member-uuid', setMembers: [] },
    ],
  } as unknown as LabOrderConcept;
  const standaloneTest = { uuid: 'test-uuid', setMembers: [] } as unknown as LabOrderConcept;
  const savedGroup = {
    uuid: 'group-obs-uuid',
    obsDatetime: '2026-01-15T08:30:00.000+0000',
    concept: { uuid: 'panel-uuid' },
    groupMembers: [{ uuid: 'first-obs-uuid', concept: { uuid: 'first-member-uuid' }, value: 60 }],
  } as Observation;

  test('updates the observation of a value that already has one', () => {
    expect(createResultSaveRequests([panel], [savedGroup], order, [['first-member-uuid', 65]], 'FINAL')).toEqual([
      {
        conceptUuids: ['first-member-uuid'],
        action: 'update',
        observationUuid: 'first-obs-uuid',
        payload: { value: 65 },
      },
    ]);
  });

  test('adds the members without an observation to the saved group of their panel in one request', () => {
    const requests = createResultSaveRequests(
      [panel],
      [savedGroup],
      order,
      [
        ['first-member-uuid', 65],
        ['second-member-uuid', 45],
        ['third-member-uuid', 30],
      ],
      'FINAL',
    );

    expect(requests).toHaveLength(2);
    expect(requests[0]).toMatchObject({ action: 'update', observationUuid: 'first-obs-uuid' });
    expect(requests[1]).toEqual({
      conceptUuids: ['second-member-uuid', 'third-member-uuid'],
      action: 'addMembers',
      observationUuid: 'group-obs-uuid',
      payload: {
        groupMembers: [
          {
            person: 'patient-uuid',
            concept: 'second-member-uuid',
            obsDatetime: '2026-01-15T08:30:00.000+0000',
            order: 'order-uuid',
            value: 45,
            status: 'FINAL',
          },
          {
            person: 'patient-uuid',
            concept: 'third-member-uuid',
            obsDatetime: '2026-01-15T08:30:00.000+0000',
            order: 'order-uuid',
            value: 30,
            status: 'FINAL',
          },
        ],
      },
    });
  });

  test('creates the group with its members when the panel has no saved group', () => {
    const [request] = createResultSaveRequests([panel], [], order, [['second-member-uuid', 45]], 'FINAL');

    expect(request).toMatchObject({
      conceptUuids: ['second-member-uuid'],
      action: 'create',
      payload: {
        person: 'patient-uuid',
        concept: 'panel-uuid',
        encounter: 'encounter-uuid',
        order: 'order-uuid',
        status: 'FINAL',
        groupMembers: [{ person: 'patient-uuid', concept: 'second-member-uuid', order: 'order-uuid', value: 45 }],
      },
    });
  });

  test('creates an observation for a test outside a panel that has none', () => {
    const [request] = createResultSaveRequests([standaloneTest], [savedGroup], order, [['test-uuid', 12]], 'FINAL');

    expect(request).toMatchObject({
      conceptUuids: ['test-uuid'],
      action: 'create',
      payload: {
        person: 'patient-uuid',
        concept: 'test-uuid',
        encounter: 'encounter-uuid',
        order: 'order-uuid',
        value: 12,
        status: 'FINAL',
      },
    });
  });
});
