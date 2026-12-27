import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import useSWR from 'swr';
import { openmrsFetch, restBaseUrl } from '@openmrs/esm-framework';
import { taskListSWRKey, useTaskList } from './task-list.resource';

vi.mock('swr', () => ({
  default: vi.fn(),
}));

const mockUseSWR = vi.mocked(useSWR);

describe('taskListSWRKey', () => {
  it('returns null when patientUuid is empty', () => {
    expect(taskListSWRKey('')).toBeNull();
  });

  it('returns the careplan endpoint key when patientUuid is provided', () => {
    expect(taskListSWRKey('patient-123')).toBe(`${restBaseUrl}/tasks/careplan?subject=Patient/patient-123`);
  });
});

describe('useTaskList', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseSWR.mockReturnValue({
      data: undefined,
      isLoading: false,
      error: undefined,
      mutate: vi.fn(),
      isValidating: false,
    } as ReturnType<typeof useSWR>);
  });

  it('passes null SWR key when patientUuid is empty and loads tasks once UUID is available', () => {
    const { result, rerender } = renderHook(({ patientUuid }) => useTaskList(patientUuid), {
      initialProps: { patientUuid: '' },
    });

    expect(mockUseSWR).toHaveBeenCalledWith(null, openmrsFetch);
    expect(result.current.tasks).toEqual([]);

    mockUseSWR.mockReturnValue({
      data: {
        data: {
          entry: [
            {
              resource: {
                id: 'task-1',
                status: 'active',
                created: '2026-01-01T00:00:00Z',
                activity: [
                  {
                    detail: {
                      description: 'Follow up labs',
                      status: 'not-started',
                    },
                  },
                ],
              },
            },
          ],
        },
      },
      isLoading: false,
      error: undefined,
      mutate: vi.fn(),
      isValidating: false,
    } as unknown as ReturnType<typeof useSWR>);

    rerender({ patientUuid: 'patient-123' });

    expect(mockUseSWR).toHaveBeenLastCalledWith(
      `${restBaseUrl}/tasks/careplan?subject=Patient/patient-123`,
      openmrsFetch,
    );
    expect(result.current.tasks).toHaveLength(1);
    expect(result.current.tasks[0]).toMatchObject({
      uuid: 'task-1',
      name: 'Follow up labs',
      completed: false,
    });
  });
});
