import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SWRConfig } from 'swr';
import {
  type FetchResponse,
  getDefaultsFromConfigSchema,
  openmrsFetch,
  useConfig,
  useFhirFetchAll,
} from '@openmrs/esm-framework';
import { type Config, configSchema } from '../config-schema';
import AddTaskForm from './add-task-form.component';
import { type PlanDefinition, useSystemTasks } from './task-list.resource';

const mockOpenmrsFetch = vi.mocked(openmrsFetch);
const mockUseConfig = vi.mocked(useConfig<Config>);
const mockUseFhirFetchAll = vi.mocked(useFhirFetchAll);
const useRealFhirFetchAll = mockUseFhirFetchAll.getMockImplementation()!;

const pageSize = 10;

const createPlanDefinition = (index: number): PlanDefinition => ({
  resourceType: 'PlanDefinition',
  id: `system-task-${index}`,
  name: `task-${index}`,
  title: `System task ${index}`,
  status: 'active',
  action: [
    {
      reason: [{ text: `Reason ${index}` }],
      extension: [{ url: 'http://openmrs.org/fhir/StructureDefinition/activity-priority', valueCode: 'high' }],
    },
  ],
});

/** Answers like the FHIR server: one page of system tasks, with a link to the next page if there is one. */
const serveSystemTasks = (count: number) => async (url: string) => {
  const { origin, pathname, searchParams } = new URL(url, window.location.origin);

  if (pathname.includes('/tasks/careplan/')) {
    return {
      data: {
        resourceType: 'CarePlan',
        id: 'task-uuid',
        instantiatesCanonical: ['PlanDefinition/system-task-12'],
        activity: [{ detail: { status: 'not-started', description: 'System task 12' } }],
      },
    } as FetchResponse;
  }

  if (!pathname.endsWith('/PlanDefinition') && !searchParams.has('_getpages')) {
    return { data: { results: [] } } as FetchResponse;
  }

  const offset = Number(searchParams.get('_getpagesoffset') ?? 0);
  const nextOffset = offset + pageSize;
  const planDefinitions = Array.from({ length: count }, (_, index) => createPlanDefinition(index + 1));

  return {
    data: {
      resourceType: 'Bundle',
      total: count,
      link:
        nextOffset < count
          ? [
              {
                relation: 'next',
                url: `${origin}/openmrs/ws/fhir2/R4?_getpages=search-id&_getpagesoffset=${nextOffset}&_count=${pageSize}`,
              },
            ]
          : [],
      ...(count > 0 && {
        entry: planDefinitions.slice(offset, nextOffset).map((resource) => ({ resource })),
      }),
    },
  } as FetchResponse;
};

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0, shouldRetryOnError: false }}>
    {children}
  </SWRConfig>
);

describe('system tasks', () => {
  beforeEach(() => {
    mockUseConfig.mockReturnValue(getDefaultsFromConfigSchema(configSchema));
    mockOpenmrsFetch.mockReset();
    mockUseFhirFetchAll.mockImplementation(function useFetchAllWithMockFetch(url, options) {
      return useRealFhirFetchAll(url, { ...options, fetcher: openmrsFetch });
    });
  });

  afterEach(() => {
    mockUseFhirFetchAll.mockImplementation(useRealFhirFetchAll);
  });

  describe('useSystemTasks', () => {
    it('returns the system tasks from every page', async () => {
      mockOpenmrsFetch.mockImplementation(serveSystemTasks(25));

      const { result } = renderHook(() => useSystemTasks(), { wrapper });

      expect(result.current.systemTasks).toEqual([]);
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.systemTasks).toHaveLength(25);
      expect(result.current.systemTasks[24]).toEqual(
        expect.objectContaining({ uuid: 'system-task-25', title: 'System task 25', rationale: 'Reason 25' }),
      );
    });

    it('returns the same array on every render', async () => {
      mockOpenmrsFetch.mockImplementation(serveSystemTasks(12));

      const { result, rerender } = renderHook(() => useSystemTasks(), { wrapper });

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      const { systemTasks } = result.current;
      rerender();
      expect(result.current.systemTasks).toBe(systemTasks);
    });

    it('returns no system tasks when the server has none', async () => {
      mockOpenmrsFetch.mockImplementation(serveSystemTasks(0));

      const { result } = renderHook(() => useSystemTasks(), { wrapper });

      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.systemTasks).toEqual([]);
    });

    it('stops loading when a later page fails', async () => {
      const serve = serveSystemTasks(12);
      mockOpenmrsFetch.mockImplementation((url) =>
        url.includes('_getpages') ? Promise.reject(new Error('Server error')) : serve(url),
      );

      const { result } = renderHook(() => useSystemTasks(), { wrapper });

      await waitFor(() => expect(result.current.error).toEqual(new Error('Server error')));
      expect(result.current.isLoading).toBe(false);
    });
  });

  describe('AddTaskForm', () => {
    it('fills in the defaults of a system task that is not on the first page', async () => {
      const user = userEvent.setup();
      mockOpenmrsFetch.mockImplementation(serveSystemTasks(12));

      render(<AddTaskForm patientUuid="patient-uuid" activeVisit={null} onClose={vi.fn()} />, { wrapper });

      await user.type(await screen.findByRole('combobox', { name: /task name/i }), 'System task 12');
      await user.click(screen.getByRole('option', { name: 'System task 12' }));

      expect(screen.getByRole('textbox', { name: /explain briefly/i })).toHaveValue('Reason 12');
      expect(screen.queryByText('Custom task')).not.toBeInTheDocument();
    });

    it('recognizes a system task that is not on the first page and keeps what the user types', async () => {
      const user = userEvent.setup();
      mockOpenmrsFetch.mockImplementation(serveSystemTasks(12));

      render(<AddTaskForm patientUuid="patient-uuid" activeVisit={null} onClose={vi.fn()} editTaskUuid="task-uuid" />, {
        wrapper,
      });

      expect(await screen.findByText(/task name cannot be changed/i)).toBeInTheDocument();

      const rationale = screen.getByRole('textbox', { name: /explain briefly/i });
      await user.type(rationale, 'Seen last week');
      expect(rationale).toHaveValue('Seen last week');
    });
  });
});
