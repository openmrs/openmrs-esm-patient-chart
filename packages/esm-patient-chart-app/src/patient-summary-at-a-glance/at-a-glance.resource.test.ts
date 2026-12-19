import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { SWRConfig } from 'swr';
import {
  getDefaultsFromConfigSchema,
  openmrsFetch,
  useConfig,
  useFhirFetchAll,
  useOpenmrsFetchAll,
} from '@openmrs/esm-framework';
import { type ChartConfig, esmPatientChartSchema } from '../config-schema';
import {
  useActiveConditions,
  useAllergyList,
  useNextAppointment,
  useOutstandingLabOrders,
  useRecentAdmissions,
} from './at-a-glance.resource';

const mockOpenmrsFetch = vi.mocked(openmrsFetch);
const mockUseConfig = vi.mocked(useConfig<ChartConfig>);
const mockUseFhirFetchAll = vi.mocked(useFhirFetchAll);
const mockUseOpenmrsFetchAll = vi.mocked(useOpenmrsFetchAll);

const config = getDefaultsFromConfigSchema(esmPatientChartSchema) as ChartConfig;

const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(SWRConfig, { value: { dedupingInterval: 0, provider: () => new Map() } }, children);

const respond = (data: unknown) => mockOpenmrsFetch.mockResolvedValue({ data } as never);

describe('patient summary at a glance data', () => {
  beforeEach(() => {
    mockOpenmrsFetch.mockReset();
    mockUseConfig.mockReturnValue(config);
  });

  it('lists only active conditions, most recent onset first', async () => {
    const condition = (id: string, text: string, status: string, onsetDateTime: string) => ({
      resource: { id, code: { text }, clinicalStatus: { coding: [{ code: status }] }, onsetDateTime },
    });
    respond({
      entry: [
        condition('c1', 'Hypertension', 'active', '2019-05-01'),
        condition('c2', 'Malaria', 'inactive', '2026-01-10'),
        condition('c3', 'Diabetes', 'active', '2024-02-03'),
      ],
    });

    const { result } = renderHook(() => useActiveConditions('patient-1'), { wrapper });

    await waitFor(() =>
      expect(result.current.conditions).toEqual([
        { id: 'c3', display: 'Diabetes' },
        { id: 'c1', display: 'Hypertension' },
      ]),
    );
    // the same request as the conditions widget, so the two share one response
    expect(mockOpenmrsFetch.mock.calls[0][0]).toBe(
      '/ws/fhir2/R4/Condition?patient=patient-1&category=http://terminology.hl7.org/CodeSystem/condition-category|problem-list-item&_count=100',
    );
  });

  it('lists severe allergies first and leaves out inactive ones', () => {
    const allergy = (id: string, text: string, criticality: string, status = 'active') => ({
      id,
      code: { text },
      criticality,
      clinicalStatus: { coding: [{ code: status }] },
    });
    mockUseFhirFetchAll.mockReturnValue({
      data: [
        allergy('a1', 'Peanuts', 'low'),
        allergy('a2', 'Aspirin', 'high', 'inactive'),
        allergy('a3', 'Penicillin', 'high'),
      ],
      error: undefined,
      isLoading: false,
    } as never);

    const { result } = renderHook(() => useAllergyList('patient-1'), { wrapper });

    expect(result.current.allergies).toEqual([
      { id: 'a3', display: 'Penicillin', severe: true },
      { id: 'a1', display: 'Peanuts', severe: false },
    ]);
  });

  describe('next appointment', () => {
    const today = (hour: number) => new Date(new Date().setHours(hour, 0, 0, 0)).getTime();
    const inDays = (days: number) => today(9) + days * 86_400_000;

    it('picks the soonest appointment still going ahead, including one earlier today', async () => {
      respond([
        { uuid: 'later', startDateTime: inDays(20), status: 'Scheduled' },
        { uuid: 'cancelled', startDateTime: inDays(1), status: 'Cancelled' },
        { uuid: 'requested', startDateTime: inDays(2), status: 'Requested' },
        { uuid: 'checked-in-today', startDateTime: today(0), status: 'CheckedIn' },
        { uuid: 'yesterday', startDateTime: inDays(-1), status: 'Scheduled' },
      ]);

      const { result } = renderHook(() => useNextAppointment('patient-1'), { wrapper });

      await waitFor(() => expect(result.current.nextAppointment?.uuid).toBe('checked-in-today'));
    });

    it('uses a key the appointments app refreshes after a change', async () => {
      respond([]);

      renderHook(() => useNextAppointment('patient-1'), { wrapper });

      await waitFor(() =>
        expect(mockOpenmrsFetch).toHaveBeenCalledWith(
          '/ws/rest/v1/appointments/search',
          expect.objectContaining({ method: 'POST', body: expect.objectContaining({ patientUuid: 'patient-1' }) }),
        ),
      );
    });
  });

  it('lists active lab orders from every care setting that the lab may still act on', () => {
    const order = (uuid: string, display: string, fulfillerStatus: string) => ({
      uuid,
      concept: { display },
      fulfillerStatus,
    });
    mockUseOpenmrsFetchAll.mockReturnValue({
      data: [
        order('o1', 'Viral load', 'IN_PROGRESS'),
        order('o2', 'CD4 count', 'COMPLETED'),
        order('o3', 'Hemoglobin', null),
        order('o4', 'Malaria smear', 'DECLINED'),
      ],
      error: undefined,
      isLoading: false,
    } as never);

    const { result } = renderHook(() => useOutstandingLabOrders('patient-1'), { wrapper });

    expect(result.current.labOrders).toEqual([
      { id: 'o1', display: 'Viral load' },
      { id: 'o3', display: 'Hemoglobin' },
    ]);
    const url = new URL(String(mockUseOpenmrsFetchAll.mock.calls[0][0]), 'http://localhost');
    expect(url.pathname).toBe('/ws/rest/v1/order');
    expect(url.searchParams.get('patient')).toBe('patient-1');
    expect(url.searchParams.get('status')).toBe('ACTIVE');
    // the status search filters on orderType; it ignores orderTypes
    expect(url.searchParams.get('orderType')).toBe(config.patientSummaryAtAGlance.labOrderTypeUuid);
    // no care setting, so inpatient lab orders are included
    expect(url.searchParams.has('careSetting')).toBe(false);
  });

  describe('recent admissions', () => {
    it('counts every admission on the server and gives the most recent one', async () => {
      mockOpenmrsFetch.mockImplementation(((url: string) =>
        Promise.resolve({
          data: url.includes('/encountertype/')
            ? { uuid: config.patientSummaryAtAGlance.admissionEncounterTypeUuid }
            : { results: [{ uuid: 'e2', encounterDatetime: '2026-08-10T10:00:00.000+0000' }], totalCount: 73 },
        })) as never);

      const { result } = renderHook(() => useRecentAdmissions('patient-1'), { wrapper });

      await waitFor(() =>
        expect(result.current.admissions).toEqual({ count: 73, latest: '2026-08-10T10:00:00.000+0000' }),
      );
      const encounterUrl = new URL(
        String(mockOpenmrsFetch.mock.calls.find(([url]) => String(url).includes('/encounter?'))[0]),
        'http://localhost',
      );
      expect(encounterUrl.searchParams.get('order')).toBe('desc');
      expect(encounterUrl.searchParams.get('limit')).toBe('1');
      expect(encounterUrl.searchParams.get('totalCount')).toBe('true');
    });

    it('reports an error rather than "none" when the server has no admission encounter type', async () => {
      mockOpenmrsFetch.mockImplementation(((url: string) =>
        url.includes('/encountertype/')
          ? Promise.reject(new Error('Not Found'))
          : Promise.resolve({ data: { results: [] } })) as never);

      const { result } = renderHook(() => useRecentAdmissions('patient-1'), { wrapper });

      await waitFor(() => expect(result.current.error?.message).toBe('Not Found'));
      expect(result.current.admissions).toBeNull();
      expect(mockOpenmrsFetch.mock.calls.some(([url]) => String(url).includes('/encounter?'))).toBe(false);
    });
  });
});
