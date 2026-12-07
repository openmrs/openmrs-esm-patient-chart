import { vi, describe, it, expect } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { getDefaultsFromConfigSchema, openmrsFetch, restBaseUrl, useConfig } from '@openmrs/esm-framework';
import { configSchema, type ConfigObject } from '../config-schema';
import { useConditionsSearch } from './conditions.resource';

const mockOpenmrsFetch = vi.mocked(openmrsFetch);
const mockUseConfig = vi.mocked(useConfig<ConfigObject>);

const conditionConceptClassUuid = '8d4918b0-c2cc-11de-8d13-0010c6dffd0f';
const conditionsSetUuid = 'c64140b1-6dec-477c-90ca-fc40c60e6cfd';

const malaria = { uuid: 'malaria-uuid', display: 'Malaria' };
const severeMalaria = { uuid: 'severe-malaria-uuid', display: 'Severe malaria' };

function mockConfig(overrides: Partial<ConfigObject> = {}) {
  mockUseConfig.mockReturnValue({
    ...(getDefaultsFromConfigSchema(configSchema) as ConfigObject),
    ...overrides,
  });
}

function requestedUrl() {
  const [url] = mockOpenmrsFetch.mock.calls[0];
  return new URL(url as string, 'http://localhost');
}

describe('useConditionsSearch', () => {
  it('searches by concept class when no concept set is configured', async () => {
    mockConfig();
    mockOpenmrsFetch.mockResolvedValue({ data: { results: [malaria] } } as any);

    const { result } = renderHook(() => useConditionsSearch('mal'));

    await waitFor(() => expect(result.current.searchResults).toEqual([malaria]));
    expect(mockOpenmrsFetch).toHaveBeenCalledTimes(1);
    const url = requestedUrl();
    expect(url.pathname).toBe(`${restBaseUrl}/concept`);
    expect(url.searchParams.get('name')).toBe('mal');
    expect(url.searchParams.get('searchType')).toBe('fuzzy');
    expect(url.searchParams.get('class')).toBe(conditionConceptClassUuid);
    expect(url.searchParams.has('memberOf')).toBe(false);
  });

  it('restricts the search to members of the configured concept set', async () => {
    mockConfig({ conditionConceptSetUuid: conditionsSetUuid });
    mockOpenmrsFetch.mockResolvedValue({ data: { results: [malaria, severeMalaria] } } as any);

    const { result } = renderHook(() => useConditionsSearch('malaria'));

    await waitFor(() => expect(result.current.searchResults).toEqual([malaria, severeMalaria]));
    expect(mockOpenmrsFetch).toHaveBeenCalledTimes(1);
    const url = requestedUrl();
    expect(url.pathname).toBe(`${restBaseUrl}/concept`);
    expect(url.searchParams.get('q')).toBe('malaria');
    expect(url.searchParams.get('memberOf')).toBe(conditionsSetUuid);
    expect(url.searchParams.has('class')).toBe(false);
    expect(url.searchParams.has('name')).toBe(false);
  });

  it('removes duplicate concepts from the results', async () => {
    mockConfig({ conditionConceptSetUuid: conditionsSetUuid });
    mockOpenmrsFetch.mockResolvedValue({ data: { results: [malaria, severeMalaria, malaria] } } as any);

    const { result } = renderHook(() => useConditionsSearch('malaria'));

    await waitFor(() => expect(result.current.searchResults).toEqual([malaria, severeMalaria]));
  });

  it('does not search for an empty search term', () => {
    mockConfig({ conditionConceptSetUuid: conditionsSetUuid });

    const { result } = renderHook(() => useConditionsSearch(''));

    expect(mockOpenmrsFetch).not.toHaveBeenCalled();
    expect(result.current.searchResults).toEqual([]);
    expect(result.current.isSearching).toBe(false);
  });
});
