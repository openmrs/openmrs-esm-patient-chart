import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { fhirBaseUrl, openmrsFetch, useFhirFetchAll, type FetchResponse } from '@openmrs/esm-framework';
import { mockFhirConditionsResponse } from '__mocks__';
import { mockPatient } from 'tools';
import { useConditions } from './conditions.resource';

const mockOpenmrsFetch = vi.mocked(openmrsFetch);
const mockUseFhirFetchAll = vi.mocked(useFhirFetchAll);
// The framework mock wraps the real hook. Run it with a mocked fetcher, so these tests cover the actual paging.
const actualUseFhirFetchAll = mockUseFhirFetchAll.getMockImplementation();
const [baseCondition] = mockFhirConditionsResponse.entry.map((entry) => entry.resource);

const nextPageUrl = `${window.location.origin}/openmrs/ws/fhir2/R4?_getpages=search-id&_getpagesoffset=100&_count=100`;

// One more condition than fits on a single page of FHIR results (100 at most by default).
const entries = Array.from({ length: 101 }, (_, index) => ({
  resource: {
    ...baseCondition,
    id: `condition-${index + 1}`,
    code: { coding: [{ code: `concept-${index + 1}`, display: `Condition ${index + 1}` }] },
  },
}));

const firstPage = {
  resourceType: 'Bundle',
  total: 101,
  link: [{ relation: 'next', url: nextPageUrl }],
  entry: entries.slice(0, 100),
};
const secondPage = { resourceType: 'Bundle', total: 101, link: [], entry: entries.slice(100) };

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <SWRConfig value={{ dedupingInterval: 0, provider: () => new Map(), shouldRetryOnError: false }}>
    {children}
  </SWRConfig>
);

function fhirResponse(bundle: object) {
  return { data: bundle } as unknown as FetchResponse;
}

function mockPages(getSecondPage: () => Promise<FetchResponse>) {
  mockOpenmrsFetch.mockImplementation((url) =>
    url === nextPageUrl ? getSecondPage() : Promise.resolve(fhirResponse(firstPage)),
  );
}

describe('useConditions', () => {
  beforeEach(() => {
    mockOpenmrsFetch.mockReset();
    mockUseFhirFetchAll.mockImplementation((url, options) =>
      actualUseFhirFetchAll(url, { ...options, fetcher: mockOpenmrsFetch }),
    );
  });

  it('returns every condition, including those beyond the first page', async () => {
    mockPages(() => Promise.resolve(fhirResponse(secondPage)));

    const { result } = renderHook(() => useConditions(mockPatient.id), { wrapper });

    await waitFor(() => expect(result.current.conditions).toHaveLength(101));

    expect(result.current.conditions.map((condition) => condition.conceptId)).toContain('concept-101');
    expect(result.current.isLoading).toBe(false);
    expect(mockOpenmrsFetch.mock.calls[0][0]).toBe(
      `${fhirBaseUrl}/Condition?patient=${mockPatient.id}&category=http://terminology.hl7.org/CodeSystem/condition-category|problem-list-item&_count=100`,
    );
  });

  it('returns no conditions when the patient has none', async () => {
    // A FHIR bundle with no results has no `entry` field.
    mockOpenmrsFetch.mockResolvedValue(fhirResponse({ resourceType: 'Bundle', total: 0 }));

    const { result } = renderHook(() => useConditions(mockPatient.id), { wrapper });

    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.conditions).toBeNull();
    expect(result.current.error).toBeUndefined();
  });

  it('stops loading and returns the error when a later page fails', async () => {
    const error = new Error('Failed to fetch the second page');
    mockPages(() => Promise.reject(error));

    const { result } = renderHook(() => useConditions(mockPatient.id), { wrapper });

    await waitFor(() => expect(result.current.error).toBe(error));

    expect(result.current.isLoading).toBe(false);
    expect(result.current.conditions).toBeNull();
  });

  it('refetches every page when mutated', async () => {
    mockPages(() => Promise.resolve(fhirResponse(secondPage)));

    const { result } = renderHook(() => useConditions(mockPatient.id), { wrapper });

    await waitFor(() => expect(result.current.conditions).toHaveLength(101));

    // The condition on the second page has been deleted
    mockPages(() => Promise.resolve(fhirResponse({ ...secondPage, total: 100, entry: undefined })));
    await result.current.mutate();

    await waitFor(() => expect(result.current.conditions).toHaveLength(100));
  });

  it('does not fetch when there is no patient', () => {
    renderHook(() => useConditions(undefined), { wrapper });

    expect(mockOpenmrsFetch).not.toHaveBeenCalled();
  });
});
