import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { type FetchResponse, openmrsFetch, useOpenmrsFetchAll } from '@openmrs/esm-framework';
import { useAreBackendModuleInstalled } from './useAreBackendModuleInstalled';

const mockOpenmrsFetch = vi.mocked(openmrsFetch);
const mockUseOpenmrsFetchAll = vi.mocked(useOpenmrsFetchAll);
const realUseOpenmrsFetchAll = mockUseOpenmrsFetchAll.getMockImplementation();

describe('useAreBackendModuleInstalled', () => {
  it('finds modules on every page of the module list', async () => {
    mockUseOpenmrsFetchAll.mockImplementation((url, options) =>
      realUseOpenmrsFetchAll(url, { ...options, fetcher: openmrsFetch }),
    );
    const firstPage = Array.from({ length: 50 }, (_, i) => ({ uuid: `module${i + 1}` }));
    mockOpenmrsFetch.mockImplementation((url: string) => {
      const data = url.includes('startIndex=50')
        ? { results: [{ uuid: 'fhirproxy' }, { uuid: 'billing' }] }
        : {
            results: firstPage,
            links: [{ rel: 'next', uri: 'http://localhost/openmrs/ws/rest/v1/module?v=custom:(uuid)&startIndex=50' }],
          };
      return Promise.resolve({ data } as FetchResponse);
    });

    const { result } = renderHook(() => useAreBackendModuleInstalled(['fhirproxy', 'billing']));

    await waitFor(() => expect(result.current.isCheckingModules).toBe(false));
    expect(result.current.areModulesInstalled).toBe(true);
  });
});
