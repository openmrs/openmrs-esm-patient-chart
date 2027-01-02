import React from 'react';
import { SWRConfig } from 'swr';
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, type Mock } from 'vitest';
import { openmrsFetch } from '@openmrs/esm-framework';
import { useEnrollments } from './programs.resource';

const mockOpenmrsFetch = openmrsFetch as Mock;

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <SWRConfig value={{ dedupingInterval: 0, provider: () => new Map() }}>{children}</SWRConfig>
);

describe('useEnrollments', () => {
  it('does not sort the SWR-cached enrollments array in place', async () => {
    const results = [
      { uuid: 'a', dateEnrolled: '2020-01-01', dateCompleted: null, program: { uuid: 'program-a' } },
      { uuid: 'b', dateEnrolled: '2023-01-01', dateCompleted: null, program: { uuid: 'program-b' } },
    ];
    mockOpenmrsFetch.mockResolvedValue({ data: { results } });

    const { result } = renderHook(() => useEnrollments('patient-uuid'), { wrapper });

    await waitFor(() => expect(result.current.data).not.toBeNull());

    // The hook returns enrollments newest first, but leaves SWR's cached response in its original order.
    expect(result.current.data?.map((enrollment) => enrollment.uuid)).toEqual(['b', 'a']);
    expect(results.map((enrollment) => enrollment.uuid)).toEqual(['a', 'b']);
  });
});
