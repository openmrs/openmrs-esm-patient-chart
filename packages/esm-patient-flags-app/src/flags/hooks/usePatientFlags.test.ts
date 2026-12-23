import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { type FetchResponse, openmrsFetch, restBaseUrl, useOpenmrsFetchAll } from '@openmrs/esm-framework';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import { disablePatientFlag, enablePatientFlag, usePatientFlags } from './usePatientFlags';

const mockOpenmrsFetch = vi.mocked(openmrsFetch);
const mockUseOpenmrsFetchAll = vi.mocked(useOpenmrsFetchAll);
const useRealOpenmrsFetchAll = mockUseOpenmrsFetchAll.getMockImplementation()!;

const pageSize = 50;
const patientFlagsUrl = `${restBaseUrl}/patientflags/patientflag?patient=patient-uuid&v=full`;
const flagDefinitionsUrl = `${restBaseUrl}/patientflags/flag?v=full`;

const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(
    SWRConfig,
    { value: { provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false } },
    children,
  );

const createFlagDefinition = (index: number) => ({
  uuid: `definition-${index}`,
  display: `Flag ${index}`,
  priority: { uuid: 'priority-uuid', name: index === 60 ? 'risk' : 'info', rank: 1 },
  tags: [],
});

const createPatientFlag = (index: number) => ({
  uuid: `patient-flag-${index}`,
  message: `Flag ${index}`,
  voided: false,
  flag: { uuid: `definition-${index}`, display: `Flag ${index}` },
  patient: { uuid: 'patient-uuid', display: 'Test Patient' },
  tags: [],
  auditInfo: { dateCreated: '2026-01-01T00:00:00.000+0000' },
});

const range = (count: number) => Array.from({ length: count }, (_, index) => index + 1);

/** Answers like the REST module: one page of results, with a link to the next page if there is one. */
const servePages = (collections: Record<string, Array<unknown>>) => async (url: string) => {
  const { pathname, search, searchParams, origin } = new URL(url, window.location.origin);
  const startIndex = Number(searchParams.get('startIndex') ?? 0);
  const collectionUrl = `${pathname}${search}`.replace(/&startIndex=\d+/, '');
  const results = collections[collectionUrl];
  const nextIndex = startIndex + pageSize;

  return {
    data: {
      results: results.slice(startIndex, nextIndex),
      links:
        nextIndex < results.length
          ? [{ rel: 'next', uri: `${origin}${collectionUrl}&startIndex=${nextIndex}`, resourceAlias: null }]
          : [],
    },
  } as FetchResponse;
};

describe('usePatientFlags', () => {
  beforeEach(() => {
    mockOpenmrsFetch.mockReset();
    mockUseOpenmrsFetchAll.mockImplementation(function useFetchAllWithMockFetch(url, options) {
      return useRealOpenmrsFetchAll(url, { ...options, fetcher: openmrsFetch });
    });
  });

  afterEach(() => {
    mockUseOpenmrsFetchAll.mockImplementation(useRealOpenmrsFetchAll);
  });

  it('finds the priority of a flag whose definition is not on the first page', async () => {
    mockOpenmrsFetch.mockImplementation(
      servePages({
        [patientFlagsUrl]: [createPatientFlag(60)],
        [flagDefinitionsUrl]: range(60).map(createFlagDefinition),
      }),
    );

    const { result } = renderHook(() => usePatientFlags('patient-uuid'), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.flags).toHaveLength(1);
    expect(result.current.flags[0].flagDefinition?.priority.name).toBe('risk');
  });

  it('returns the flags from every page', async () => {
    mockOpenmrsFetch.mockImplementation(
      servePages({
        [patientFlagsUrl]: range(60).map(createPatientFlag),
        [flagDefinitionsUrl]: range(60).map(createFlagDefinition),
      }),
    );

    const { result } = renderHook(() => usePatientFlags('patient-uuid'), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.flags).toHaveLength(60);
  });

  it('reports an error instead of loading forever when a later page fails', async () => {
    const serve = servePages({
      [patientFlagsUrl]: [createPatientFlag(60)],
      [flagDefinitionsUrl]: range(60).map(createFlagDefinition),
    });
    mockOpenmrsFetch.mockImplementation((url) =>
      url.includes('startIndex') ? Promise.reject(new Error('Server error')) : serve(url),
    );

    const { result } = renderHook(() => usePatientFlags('patient-uuid'), { wrapper });

    await waitFor(() => expect(result.current.error?.message).toBe('Server error'));
    expect(result.current.isLoading).toBe(false);
  });

  it('updates every place that shows the flags after a change', async () => {
    const patientFlags = [createPatientFlag(1)];
    mockOpenmrsFetch.mockImplementation(
      servePages({ [patientFlagsUrl]: patientFlags, [flagDefinitionsUrl]: range(1).map(createFlagDefinition) }),
    );

    const { result } = renderHook(
      () => ({ workspace: usePatientFlags('patient-uuid'), flagsList: usePatientFlags('patient-uuid') }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.flagsList.flags[0]?.voided).toBe(false));

    patientFlags[0] = { ...patientFlags[0], voided: true };
    await act(async () => {
      await result.current.workspace.mutate();
    });

    expect(result.current.flagsList.flags[0].voided).toBe(true);
  });

  it('does not fetch anything without a patient', () => {
    const { result } = renderHook(() => usePatientFlags(''), { wrapper });

    expect(mockOpenmrsFetch).not.toHaveBeenCalled();
    expect(result.current.flags).toEqual([]);
    expect(result.current.isLoading).toBe(false);
  });
});

describe('usePatientFlags resource helpers', () => {
  beforeEach(() => {
    mockOpenmrsFetch.mockReset();
  });

  it('asks the server to undelete the patient flag when enabling it', async () => {
    mockOpenmrsFetch.mockResolvedValue({ ok: true, status: 200 } as FetchResponse);

    await enablePatientFlag('flag-uuid-1');

    expect(mockOpenmrsFetch).toHaveBeenCalledWith(
      `${restBaseUrl}/patientflags/patientflag/flag-uuid-1`,
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: { deleted: 'false' },
      }),
    );
  });

  it('uses DELETE to disable a flag', async () => {
    mockOpenmrsFetch.mockResolvedValue({ ok: true, status: 204 } as FetchResponse);

    await disablePatientFlag('flag-uuid-2');

    expect(mockOpenmrsFetch).toHaveBeenCalledWith(
      `${restBaseUrl}/patientflags/patientflag/flag-uuid-2`,
      expect.objectContaining({
        method: 'DELETE',
      }),
    );
  });
});
