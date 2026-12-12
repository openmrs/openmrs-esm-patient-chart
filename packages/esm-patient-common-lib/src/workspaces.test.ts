import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { launchWorkspace2, showModal, useLayoutType, type Visit } from '@openmrs/esm-framework';
import {
  setPatientChartWorkspaceGroupVisitUuid,
  usePatientChartStore,
  whenWorkspaceGroupHasVisit,
} from './store/patient-chart-store';
import { useSystemVisitSetting } from './useSystemVisitSetting';
import {
  getPatientAndVisitProps,
  getPatientChartWindowProps,
  useActionMenuButtonLaunchProps,
  useLaunchWorkspaceRequiringVisit,
  useStartVisitIfNeeded,
  useShowPatientBanner,
} from './workspaces';

vi.mock('./useSystemVisitSetting', () => ({
  useSystemVisitSetting: vi.fn(),
}));

const mockShowModal = vi.mocked(showModal);
const mockUseSystemVisitSetting = vi.mocked(useSystemVisitSetting);

const patient = { id: 'patient-uuid' } as fhir.Patient;
const visit = { uuid: 'visit-uuid', patient: { uuid: patient.id } } as Visit;

function setUpStartVisitIfNeeded() {
  const { result } = renderHook(() => ({
    store: usePatientChartStore(patient.id),
    startVisitIfNeeded: useStartVisitIfNeeded(patient.id),
  }));
  act(() => result.current.store.setPatient(patient));
  return result;
}

function trackSettlement(promise: Promise<boolean>) {
  const settlement: { settled: boolean; value?: boolean } = { settled: false };
  promise.then((value) => {
    settlement.settled = true;
    settlement.value = value;
  });
  return settlement;
}

function getModalProps(modalName: string) {
  const call = mockShowModal.mock.calls.find(([name]) => name === modalName);
  return call[1] as Record<string, any>;
}

describe('useStartVisitIfNeeded', () => {
  beforeEach(() => {
    mockShowModal.mockReturnValue(vi.fn());
    mockUseSystemVisitSetting.mockReturnValue({
      systemVisitEnabled: true,
      errorFetchingSystemVisitSetting: null,
      isLoadingSystemVisitSetting: false,
    });
  });

  afterEach(() => {
    const { result } = renderHook(() => usePatientChartStore(patient.id));
    act(() => {
      result.current.setActiveVisit(null);
      result.current.setPatient(null);
      setPatientChartWorkspaceGroupVisitUuid(null);
    });
  });

  it('resolves true without prompting when the patient already has a visit context', async () => {
    const result = setUpStartVisitIfNeeded();
    act(() => result.current.store.setActiveVisit(visit));

    await expect(result.current.startVisitIfNeeded()).resolves.toBe(true);
    expect(mockShowModal).not.toHaveBeenCalled();
  });

  it('waits for the workspace group to have the new visit before resolving a started visit', async () => {
    const result = setUpStartVisitIfNeeded();

    let promise: Promise<boolean>;
    act(() => {
      promise = result.current.startVisitIfNeeded();
    });
    const settlement = trackSettlement(promise);
    const { onVisitStarted } = getModalProps('start-visit-dialog');

    await act(async () => {
      result.current.store.setActiveVisit(visit);
      onVisitStarted(visit);
    });
    expect(settlement.settled).toBe(false);

    await act(async () => setPatientChartWorkspaceGroupVisitUuid(visit.uuid));
    expect(settlement).toEqual({ settled: true, value: true });
  });

  it('resolves false without waiting for the workspace group when the started visit is in the past', async () => {
    const result = setUpStartVisitIfNeeded();

    let promise: Promise<boolean>;
    act(() => {
      promise = result.current.startVisitIfNeeded();
    });
    const settlement = trackSettlement(promise);
    const { onVisitStarted } = getModalProps('start-visit-dialog');

    // A past visit never becomes the active visit, so the store is not updated
    await act(async () => onVisitStarted({ ...visit, stopDatetime: '2020-01-01T10:00:00.000+0000' }));
    expect(settlement).toEqual({ settled: true, value: false });

    // A later active visit must not resolve the already settled prompt (or any stale resolver) again
    await act(async () => {
      result.current.store.setActiveVisit(visit);
      setPatientChartWorkspaceGroupVisitUuid(visit.uuid);
    });
    expect(settlement).toEqual({ settled: true, value: false });
  });

  it('resolves false and closes the dialog when starting a visit is cancelled', async () => {
    const dispose = vi.fn();
    mockShowModal.mockReturnValue(dispose);
    const result = setUpStartVisitIfNeeded();

    let promise: Promise<boolean>;
    act(() => {
      promise = result.current.startVisitIfNeeded();
    });
    const { onCancel } = getModalProps('start-visit-dialog');
    act(() => onCancel());

    await expect(promise).resolves.toBe(false);
    expect(dispose).toHaveBeenCalledOnce();
  });

  it('resolves every pending prompt once the workspace group has the new visit', async () => {
    const result = setUpStartVisitIfNeeded();

    let first: Promise<boolean>;
    let second: Promise<boolean>;
    act(() => {
      first = result.current.startVisitIfNeeded();
      second = result.current.startVisitIfNeeded();
    });
    const dialogs = mockShowModal.mock.calls
      .filter(([name]) => name === 'start-visit-dialog')
      .map(([, props]) => props as Record<string, any>);
    expect(dialogs).toHaveLength(2);

    await act(async () => {
      result.current.store.setActiveVisit(visit);
      dialogs.forEach(({ onVisitStarted }) => onVisitStarted(visit));
    });
    await act(async () => setPatientChartWorkspaceGroupVisitUuid(visit.uuid));

    await expect(first).resolves.toBe(true);
    await expect(second).resolves.toBe(true);
  });

  it('still resolves a started visit after the component that asked has unmounted', async () => {
    const { result, unmount } = renderHook(() => ({
      store: usePatientChartStore(patient.id),
      startVisitIfNeeded: useStartVisitIfNeeded(patient.id),
    }));
    act(() => result.current.store.setPatient(patient));

    let promise: Promise<boolean>;
    act(() => {
      promise = result.current.startVisitIfNeeded();
    });
    const settlement = trackSettlement(promise);
    const { onVisitStarted } = getModalProps('start-visit-dialog');
    const { setActiveVisit } = result.current.store;

    // The chart relaunching its workspace group closes the workspace that asked
    unmount();
    await act(async () => {
      setActiveVisit(visit);
      onVisitStarted(visit);
    });
    await act(async () => setPatientChartWorkspaceGroupVisitUuid(visit.uuid));

    expect(settlement).toEqual({ settled: true, value: true });
  });
});

describe('whenWorkspaceGroupHasVisit', () => {
  afterEach(() => {
    const { result } = renderHook(() => usePatientChartStore(patient.id));
    act(() => {
      result.current.setActiveVisit(null);
      result.current.setPatient(null);
      setPatientChartWorkspaceGroupVisitUuid(null);
    });
  });

  function openChart() {
    const { result } = renderHook(() => usePatientChartStore(patient.id));
    act(() => result.current.setPatient(patient));
    return result;
  }

  it('runs at once when the workspace group already has the visit', () => {
    const store = openChart();
    act(() => {
      store.current.setActiveVisit(visit);
      setPatientChartWorkspaceGroupVisitUuid(visit.uuid);
    });
    const callback = vi.fn();

    whenWorkspaceGroupHasVisit(patient.id, callback);

    expect(callback).toHaveBeenCalledOnce();
  });

  it('runs once the workspace group has been relaunched with the visit, and only once', () => {
    const store = openChart();
    const callback = vi.fn();

    whenWorkspaceGroupHasVisit(patient.id, callback);
    act(() => store.current.setActiveVisit(visit));
    expect(callback).not.toHaveBeenCalled();

    act(() => setPatientChartWorkspaceGroupVisitUuid(visit.uuid));
    act(() => setPatientChartWorkspaceGroupVisitUuid(visit.uuid));
    expect(callback).toHaveBeenCalledOnce();
  });

  it('gives up when the chart moves to another patient first', () => {
    const store = openChart();
    const callback = vi.fn();

    whenWorkspaceGroupHasVisit(patient.id, callback);
    act(() => store.current.setPatient({ id: 'another-patient' } as fhir.Patient));
    act(() => {
      store.current.setPatient(patient);
      store.current.setActiveVisit(visit);
      setPatientChartWorkspaceGroupVisitUuid(visit.uuid);
    });

    expect(callback).not.toHaveBeenCalled();
  });

  it('keeps waiting across a temporary patient clear when the same patient is restored', async () => {
    const store = openChart();
    const callback = vi.fn();

    whenWorkspaceGroupHasVisit(patient.id, callback);
    // usePatientChartPatientAndVisit clears the patient in effect cleanup before restoring it in the same commit
    await act(async () => {
      store.current.setPatient(null);
      store.current.setPatient({ ...patient });
    });
    await act(async () => {
      store.current.setActiveVisit(visit);
      setPatientChartWorkspaceGroupVisitUuid(visit.uuid);
    });

    expect(callback).toHaveBeenCalledOnce();
  });

  it('gives up when leaving the chart clears the patient without restoring it', async () => {
    const store = openChart();
    const callback = vi.fn();

    whenWorkspaceGroupHasVisit(patient.id, callback);
    await act(async () => store.current.setPatient(null));
    act(() => {
      store.current.setPatient(patient);
      store.current.setActiveVisit(visit);
      setPatientChartWorkspaceGroupVisitUuid(visit.uuid);
    });

    expect(callback).not.toHaveBeenCalled();
  });
});

describe('getPatientChartWindowProps', () => {
  afterEach(() => {
    const { result } = renderHook(() => usePatientChartStore(patient.id));
    act(() => {
      result.current.setActiveVisit(null);
      result.current.setPatient(null);
      setPatientChartWorkspaceGroupVisitUuid(null, null);
    });
  });

  it('returns the props the workspace group was launched with, not the latest store values', () => {
    const { result } = renderHook(() => usePatientChartStore(patient.id));
    const groupProps = {
      patient,
      patientUuid: patient.id,
      activeVisit: visit,
      showPatientBanner: 'tabletOnly' as const,
    };
    act(() => result.current.setPatient(patient));
    act(() => {
      result.current.setActiveVisit({ ...visit });
      setPatientChartWorkspaceGroupVisitUuid(visit.uuid, groupProps);
    });

    expect(getPatientChartWindowProps(patient.id)).toEqual({ patient, patientUuid: patient.id, visitContext: visit });
    expect(getPatientChartWindowProps(patient.id).visitContext).toBe(visit);
  });

  it('falls back to the store values when no workspace group was launched', () => {
    const { result } = renderHook(() => usePatientChartStore(patient.id));
    act(() => result.current.setPatient(patient));
    act(() => result.current.setActiveVisit(visit));

    expect(getPatientChartWindowProps(patient.id)).toEqual({
      patient,
      patientUuid: patient.id,
      visitContext: visit,
    });
  });

  it('ignores group props that belong to the previous patient', () => {
    const { result } = renderHook(() => usePatientChartStore(patient.id));
    const previousPatientGroupProps = {
      patient: { ...patient, id: 'previous-patient-uuid' },
      patientUuid: 'previous-patient-uuid',
      activeVisit: visit,
      showPatientBanner: 'tabletOnly' as const,
    };
    act(() => result.current.setPatient(patient));
    act(() => setPatientChartWorkspaceGroupVisitUuid(visit.uuid, previousPatientGroupProps));

    expect(getPatientChartWindowProps(patient.id)).toEqual({
      patient,
      patientUuid: patient.id,
      visitContext: null,
    });
  });

  it("does not return another patient's chart context", () => {
    const { result } = renderHook(() => usePatientChartStore(patient.id));
    act(() => result.current.setPatient(patient));
    act(() => result.current.setActiveVisit(visit));

    expect(getPatientChartWindowProps('other-patient-uuid')).toEqual({
      patient: null,
      patientUuid: 'other-patient-uuid',
      visitContext: null,
    });
  });
});

describe('getPatientAndVisitProps', () => {
  it('prefers window props over the deprecated workspace props', () => {
    const otherPatient = { id: 'other' } as fhir.Patient;
    expect(
      getPatientAndVisitProps(
        { patient, patientUuid: patient.id, visitContext: visit },
        { patient: otherPatient, patientUuid: 'other', visitContext: null },
      ),
    ).toEqual({ patient, patientUuid: patient.id, visitContext: visit });
  });

  it("falls back to the patient's id when only a patient is given", () => {
    expect(getPatientAndVisitProps({ patient, visitContext: visit }, undefined)).toEqual({
      patient,
      patientUuid: patient.id,
      visitContext: visit,
    });
  });

  it('falls back to workspace props when there are no window props', () => {
    expect(getPatientAndVisitProps(null, { patient, patientUuid: patient.id, visitContext: visit })).toEqual({
      patient,
      patientUuid: patient.id,
      visitContext: visit,
    });
  });

  it('falls back to group props when a launch supplies neither window props nor workspace props', () => {
    expect(getPatientAndVisitProps(null, undefined, { patient, patientUuid: patient.id, activeVisit: visit })).toEqual({
      patient,
      patientUuid: patient.id,
      visitContext: visit,
    });
  });

  it("doesn't mix the group's visit into a patient given by the window", () => {
    expect(
      getPatientAndVisitProps({ patient, patientUuid: patient.id, visitContext: null }, undefined, {
        patient,
        patientUuid: patient.id,
        activeVisit: visit,
      }),
    ).toEqual({ patient, patientUuid: patient.id, visitContext: null });
  });

  it('prefers workspace props over group props', () => {
    const otherPatient = { id: 'other' } as fhir.Patient;
    expect(
      getPatientAndVisitProps(
        undefined,
        { patient, patientUuid: patient.id, visitContext: visit },
        { patient: otherPatient, patientUuid: 'other', activeVisit: null },
      ),
    ).toEqual({ patient, patientUuid: patient.id, visitContext: visit });
  });
});

describe('useLaunchWorkspaceRequiringVisit', () => {
  const mockLaunchWorkspace2 = vi.mocked(launchWorkspace2);

  beforeEach(() => {
    mockUseSystemVisitSetting.mockReturnValue({
      systemVisitEnabled: false,
      errorFetchingSystemVisitSetting: null,
      isLoadingSystemVisitSetting: false,
    });
  });

  afterEach(() => {
    const { result } = renderHook(() => usePatientChartStore(patient.id));
    act(() => {
      result.current.setActiveVisit(null);
      result.current.setPatient(null);
      setPatientChartWorkspaceGroupVisitUuid(null, null);
    });
    mockLaunchWorkspace2.mockClear();
  });

  it('supplies the patient chart window props, which the caller can override', async () => {
    const { result } = renderHook(() => ({
      store: usePatientChartStore(patient.id),
      launch: useLaunchWorkspaceRequiringVisit(patient.id, 'some-workspace'),
    }));
    act(() => result.current.store.setPatient(patient));
    act(() => result.current.store.setActiveVisit(visit));

    await act(async () => result.current.launch({ a: 1 } as any, { extra: true }));

    await vi.waitFor(() => expect(mockLaunchWorkspace2).toHaveBeenCalledTimes(1));
    expect(mockLaunchWorkspace2).toHaveBeenCalledWith(
      'some-workspace',
      { a: 1 },
      { patient, patientUuid: patient.id, visitContext: visit, extra: true },
    );
  });

  it('opens the workspace once a visit is started from the prompt while mounted', async () => {
    mockUseSystemVisitSetting.mockReturnValue({
      systemVisitEnabled: true,
      errorFetchingSystemVisitSetting: null,
      isLoadingSystemVisitSetting: false,
    });
    mockShowModal.mockReturnValue(vi.fn());
    const { result } = renderHook(() => ({
      store: usePatientChartStore(patient.id),
      launch: useLaunchWorkspaceRequiringVisit(patient.id, 'some-workspace'),
    }));
    act(() => result.current.store.setPatient(patient));

    act(() => result.current.launch({ a: 1 } as any));
    const { onVisitStarted } = getModalProps('start-visit-dialog');

    await act(async () => {
      result.current.store.setActiveVisit(visit);
      onVisitStarted(visit);
    });
    expect(mockLaunchWorkspace2).not.toHaveBeenCalled();

    const groupPropsWithVisit = {
      patient,
      patientUuid: patient.id,
      activeVisit: visit,
      showPatientBanner: 'tabletOnly' as const,
    };
    await act(async () => setPatientChartWorkspaceGroupVisitUuid(visit.uuid, groupPropsWithVisit));

    await vi.waitFor(() => expect(mockLaunchWorkspace2).toHaveBeenCalledTimes(1));
    expect(mockLaunchWorkspace2).toHaveBeenCalledWith(
      'some-workspace',
      { a: 1 },
      {
        patient,
        patientUuid: patient.id,
        visitContext: visit,
      },
    );
  });

  it('still opens the workspace once a visit is started after the calling component unmounts', async () => {
    mockUseSystemVisitSetting.mockReturnValue({
      systemVisitEnabled: true,
      errorFetchingSystemVisitSetting: null,
      isLoadingSystemVisitSetting: false,
    });
    mockShowModal.mockReturnValue(vi.fn());
    const { result, unmount } = renderHook(() => ({
      store: usePatientChartStore(patient.id),
      launch: useLaunchWorkspaceRequiringVisit(patient.id, 'some-workspace'),
    }));
    act(() => result.current.store.setPatient(patient));

    act(() => result.current.launch({ a: 1 } as any));
    const { onVisitStarted } = getModalProps('start-visit-dialog');
    const { setActiveVisit } = result.current.store;

    unmount();
    await act(async () => {
      setActiveVisit(visit);
      onVisitStarted(visit);
    });
    expect(mockLaunchWorkspace2).not.toHaveBeenCalled();

    const groupPropsWithVisit = {
      patient,
      patientUuid: patient.id,
      activeVisit: visit,
      showPatientBanner: 'tabletOnly' as const,
    };
    await act(async () => setPatientChartWorkspaceGroupVisitUuid(visit.uuid, groupPropsWithVisit));

    await vi.waitFor(() => expect(mockLaunchWorkspace2).toHaveBeenCalledTimes(1));
    expect(mockLaunchWorkspace2).toHaveBeenCalledWith(
      'some-workspace',
      { a: 1 },
      {
        patient,
        patientUuid: patient.id,
        visitContext: visit,
      },
    );
  });

  it('still opens the workspace when the patient refreshes while the workspace group is reopening', async () => {
    mockUseSystemVisitSetting.mockReturnValue({
      systemVisitEnabled: true,
      errorFetchingSystemVisitSetting: null,
      isLoadingSystemVisitSetting: false,
    });
    mockShowModal.mockReturnValue(vi.fn());
    const refreshedPatient = { ...patient };
    const { result, unmount } = renderHook(() => ({
      store: usePatientChartStore(patient.id),
      launch: useLaunchWorkspaceRequiringVisit(patient.id, 'some-workspace'),
    }));
    act(() => result.current.store.setPatient(patient));

    act(() => result.current.launch({ a: 1 } as any));
    const { onVisitStarted } = getModalProps('start-visit-dialog');
    const { setActiveVisit, setPatient } = result.current.store;

    unmount();
    await act(async () => {
      setActiveVisit(visit);
      onVisitStarted(visit);
    });
    // Simulate usePatientChartPatientAndVisit refreshing the patient object while the workspace group reopens
    await act(async () => {
      setPatient(null);
      setPatient(refreshedPatient);
    });

    const groupPropsWithVisit = {
      patient: refreshedPatient,
      patientUuid: patient.id,
      activeVisit: visit,
      showPatientBanner: 'tabletOnly' as const,
    };
    await act(async () => setPatientChartWorkspaceGroupVisitUuid(visit.uuid, groupPropsWithVisit));

    await vi.waitFor(() => expect(mockLaunchWorkspace2).toHaveBeenCalledTimes(1));
    expect(mockLaunchWorkspace2).toHaveBeenCalledWith(
      'some-workspace',
      { a: 1 },
      {
        patient: refreshedPatient,
        patientUuid: patient.id,
        visitContext: visit,
      },
    );
  });

  it('supplies the window props of the visit started by the prompt, not the visit-less props from before it', async () => {
    mockUseSystemVisitSetting.mockReturnValue({
      systemVisitEnabled: true,
      errorFetchingSystemVisitSetting: null,
      isLoadingSystemVisitSetting: false,
    });
    mockShowModal.mockReturnValue(vi.fn());
    const groupPropsWithoutVisit = {
      patient,
      patientUuid: patient.id,
      activeVisit: null,
      showPatientBanner: 'tabletOnly' as const,
    };
    const { result } = renderHook(() => ({
      store: usePatientChartStore(patient.id),
      launch: useActionMenuButtonLaunchProps(groupPropsWithoutVisit, 'some-workspace'),
    }));
    act(() => result.current.store.setPatient(patient));
    act(() => setPatientChartWorkspaceGroupVisitUuid(null, groupPropsWithoutVisit));

    // The button holds the props of the render it was clicked in, and does not wait for the launch to happen
    expect(result.current.launch.workspaceToLaunch.windowProps.visitContext).toBeNull();
    let shouldLaunch: Promise<boolean>;
    act(() => {
      shouldLaunch = result.current.launch.onBeforeWorkspaceLaunch();
    });
    const { onVisitStarted } = getModalProps('start-visit-dialog');

    // The visit is started, and the chart relaunches its workspace group with it
    await act(async () => {
      result.current.store.setActiveVisit(visit);
      onVisitStarted(visit);
    });
    expect(mockLaunchWorkspace2).not.toHaveBeenCalled();
    const groupPropsWithVisit = {
      patient,
      patientUuid: patient.id,
      activeVisit: visit,
      showPatientBanner: 'tabletOnly' as const,
    };
    await act(async () => setPatientChartWorkspaceGroupVisitUuid(visit.uuid, groupPropsWithVisit));

    await expect(shouldLaunch).resolves.toBe(false);
    await vi.waitFor(() => expect(mockLaunchWorkspace2).toHaveBeenCalledTimes(1));
    const windowProps = mockLaunchWorkspace2.mock.calls[0][2] as Record<string, unknown>;
    expect(windowProps).toMatchObject({ patientUuid: patient.id });
    expect(windowProps.visitContext).toBe(visit);
  });

  it('lets the action menu button launch with its own window props when the visit did not change', async () => {
    mockUseSystemVisitSetting.mockReturnValue({
      systemVisitEnabled: true,
      errorFetchingSystemVisitSetting: null,
      isLoadingSystemVisitSetting: false,
    });
    const groupPropsWithVisit = {
      patient,
      patientUuid: patient.id,
      activeVisit: visit,
      showPatientBanner: 'tabletOnly' as const,
    };
    const { result } = renderHook(() => ({
      store: usePatientChartStore(patient.id),
      launch: useActionMenuButtonLaunchProps(groupPropsWithVisit, 'some-workspace'),
    }));
    act(() => result.current.store.setPatient(patient));
    act(() => result.current.store.setActiveVisit(visit));
    act(() => setPatientChartWorkspaceGroupVisitUuid(visit.uuid, groupPropsWithVisit));

    await expect(result.current.launch.onBeforeWorkspaceLaunch()).resolves.toBe(true);
    expect(mockLaunchWorkspace2).not.toHaveBeenCalled();
    expect(result.current.launch.workspaceToLaunch).toMatchObject({
      workspaceName: 'some-workspace',
      windowProps: { patient, patientUuid: patient.id, visitContext: visit },
    });
  });
});

describe('useShowPatientBanner', () => {
  const mockUseLayoutType = vi.mocked(useLayoutType);

  function show(groupProps: object | null) {
    return renderHook(() => useShowPatientBanner(groupProps)).result.current;
  }

  it("shows the banner at every width by default, as ward and other hosts' group props don't set a mode", () => {
    mockUseLayoutType.mockReturnValue('large-desktop');
    expect(show({})).toBe(true);
    expect(show({ wardPatient: {} })).toBe(true);
    expect(show(null)).toBe(true);
  });

  it("shows the banner on tablet only when the group asks for 'tabletOnly'", () => {
    mockUseLayoutType.mockReturnValue('large-desktop');
    expect(show({ showPatientBanner: 'tabletOnly' })).toBe(false);
    mockUseLayoutType.mockReturnValue('tablet');
    expect(show({ showPatientBanner: 'tabletOnly' })).toBe(true);
  });
});
