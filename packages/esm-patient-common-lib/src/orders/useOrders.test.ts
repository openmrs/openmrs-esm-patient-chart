import React from 'react';
import { renderHook, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type FetchResponse, openmrsFetch } from '@openmrs/esm-framework';
import { usePatientOrders } from './useOrders';

const mockOpenmrsFetch = vi.mocked(openmrsFetch);

const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(SWRConfig, { value: { dedupingInterval: 0, provider: () => new Map() } }, children);

const requestedUrl = async (...args: Parameters<typeof usePatientOrders>) => {
  renderHook(() => usePatientOrders(...args), { wrapper });
  await waitFor(() => expect(mockOpenmrsFetch).toHaveBeenCalled());
  return new URL(String(mockOpenmrsFetch.mock.calls[0][0]), 'http://localhost');
};

describe('usePatientOrders', () => {
  beforeEach(() => {
    mockOpenmrsFetch.mockReset();
    mockOpenmrsFetch.mockResolvedValue({ data: { results: [] } } as FetchResponse);
  });

  // Without a date range the server answers with its status search, which ignores
  // `orderTypes` and would return orders of every type.
  it('filters by order type with orderType when there is no date range', async () => {
    const url = await requestedUrl('patient-uuid', 'ACTIVE', 'lab-order-type-uuid');

    expect(url.searchParams.get('status')).toBe('ACTIVE');
    expect(url.searchParams.get('orderType')).toBe('lab-order-type-uuid');
    expect(url.searchParams.has('orderTypes')).toBe(false);
  });

  it('filters by order type with orderTypes when there is a date range', async () => {
    const url = await requestedUrl('patient-uuid', 'ACTIVE', 'lab-order-type-uuid', '2026-01-01', '2026-12-31');

    expect(url.searchParams.get('activatedOnOrAfterDate')).toBe('2026-01-01');
    expect(url.searchParams.get('activatedOnOrBeforeDate')).toBe('2026-12-31');
    expect(url.searchParams.get('orderTypes')).toBe('lab-order-type-uuid');
    expect(url.searchParams.has('orderType')).toBe(false);
  });

  it('sends no order type when none is selected', async () => {
    const url = await requestedUrl('patient-uuid', 'ACTIVE');

    expect(url.searchParams.has('orderType')).toBe(false);
    expect(url.searchParams.has('orderTypes')).toBe(false);
  });
});
