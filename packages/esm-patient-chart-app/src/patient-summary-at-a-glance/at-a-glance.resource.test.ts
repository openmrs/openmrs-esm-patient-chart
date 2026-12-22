import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { SWRConfig, useSWRConfig } from 'swr';
import {
  getDefaultsFromConfigSchema,
  openmrsFetch,
  useConfig,
  useEmrConfiguration,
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
const mockUseEmrConfiguration = vi.mocked(useEmrConfiguration);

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

  it('lists active allergies, severe first, leaving out inactive, resolved and erroneous ones', () => {
    const allergy = (id: string, text: string, criticality: string, status = 'active', verification = 'confirmed') => ({
      id,
      code: { text },
      criticality,
      clinicalStatus: { coding: [{ code: status }] },
      verificationStatus: { coding: [{ code: verification }] },
    });
    mockUseFhirFetchAll.mockReturnValue({
      data: [
        allergy('a1', 'Peanuts', 'low'),
        allergy('a2', 'Aspirin', 'high', 'inactive'),
        allergy('a3', 'Penicillin', 'high'),
        allergy('a4', 'Latex', 'high', 'resolved'),
        allergy('a5', 'Sulfa', 'high', 'active', 'entered-in-error'),
        allergy('a6', 'Eggs', 'low', 'active', 'refuted'),
        { id: 'a7', code: { text: 'Shellfish' }, criticality: 'low' },
      ],
      error: undefined,
      isLoading: false,
    } as never);

    const { result } = renderHook(() => useAllergyList('patient-1'), { wrapper });

    expect(result.current.allergies).toEqual([
      { id: 'a3', display: 'Penicillin', severe: true },
      { id: 'a1', display: 'Peanuts', severe: false },
      // no clinical status: counted as active
      { id: 'a7', display: 'Shellfish', severe: false },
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

    it('refetches when the appointments app refreshes its appointments', async () => {
      respond([]);
      const { result } = renderHook(() => ({ appointment: useNextAppointment('patient-1'), swr: useSWRConfig() }), {
        wrapper,
      });
      await waitFor(() => expect(result.current.appointment.isLoading).toBe(false));
      expect(mockOpenmrsFetch).toHaveBeenCalledWith(
        '/ws/rest/v1/appointments/search',
        expect.objectContaining({ method: 'POST', body: expect.objectContaining({ patientUuid: 'patient-1' }) }),
      );
      mockOpenmrsFetch.mockClear();

      // the same filter as the appointments app's useMutateAppointments
      await act(() =>
        result.current.swr.mutate(
          (key) => Array.isArray(key) && typeof key[0] === 'string' && key[0].startsWith('/ws/rest/v1/appointment'),
        ),
      );

      expect(mockOpenmrsFetch).toHaveBeenCalledTimes(1);
    });

    it('moves on to the next day at midnight when the chart stays open', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        vi.setSystemTime(new Date(2027, 0, 14, 23, 59));
        respond([
          { uuid: 'jan-14', startDateTime: new Date(2027, 0, 14, 9).getTime(), status: 'Scheduled' },
          { uuid: 'jan-20', startDateTime: new Date(2027, 0, 20, 9).getTime(), status: 'Scheduled' },
        ]);
        const { result } = renderHook(() => useNextAppointment('patient-1'), { wrapper });
        await waitFor(() => expect(result.current.nextAppointment?.uuid).toBe('jan-14'));
        mockOpenmrsFetch.mockClear();

        await act(() => vi.advanceTimersByTimeAsync(2 * 60_000));

        await waitFor(() => expect(result.current.nextAppointment?.uuid).toBe('jan-20'));
        const body = mockOpenmrsFetch.mock.calls[0][1].body as { startDate: string };
        expect(body.startDate.startsWith('2027-01-15T00:00:00')).toBe(true);
      } finally {
        vi.useRealTimers();
      }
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
    const emrConfiguration = (admissionEncounterType: { uuid: string } | null) =>
      mockUseEmrConfiguration.mockReturnValue({
        emrConfiguration: { admissionEncounterType },
        isLoadingEmrConfiguration: false,
        errorFetchingEmrConfiguration: undefined,
        mutateEmrConfiguration: vi.fn(),
      } as never);

    it('counts every admission on the server and gives the most recent one', async () => {
      emrConfiguration({ uuid: 'admission-type' });
      respond({ results: [{ uuid: 'e2', encounterDatetime: '2026-08-10T10:00:00.000+0000' }], totalCount: 73 });

      const { result } = renderHook(() => useRecentAdmissions('patient-1'), { wrapper });

      await waitFor(() =>
        expect(result.current.admissions).toEqual({ count: 73, latest: '2026-08-10T10:00:00.000+0000' }),
      );
      const url = new URL(String(mockOpenmrsFetch.mock.calls[0][0]), 'http://localhost');
      expect(url.pathname).toBe('/ws/rest/v1/encounter');
      expect(url.searchParams.get('encounterType')).toBe('admission-type');
      expect(url.searchParams.get('order')).toBe('desc');
      expect(url.searchParams.get('limit')).toBe('1');
      expect(url.searchParams.get('totalCount')).toBe('true');
    });

    it('reports an error rather than "none" when no admission encounter type is configured', () => {
      emrConfiguration(null);

      const { result } = renderHook(() => useRecentAdmissions('patient-1'), { wrapper });

      expect(result.current.error).toBeInstanceOf(Error);
      expect(result.current.admissions).toBeNull();
      expect(mockOpenmrsFetch).not.toHaveBeenCalled();
    });
  });
});
