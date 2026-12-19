import React from 'react';
import { vi, describe, expect, it, beforeEach } from 'vitest';
import { render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { getDefaultsFromConfigSchema, launchWorkspace2, useConfig, type Visit } from '@openmrs/esm-framework';
import { type PostDataPrepFunction, useOrderBasket } from '@openmrs/esm-patient-common-lib';
import { _resetOrderBasketStore } from '@openmrs/esm-patient-common-lib/src/orders/store';
import { mockPatient } from 'tools';
import { configSchema, type ConfigObject } from '../../config-schema';
import { createEmptyLabOrder } from './test-order';
import AddLabOrder from './add-test-order.component';

const mockStartVisitIfNeeded = vi.fn<() => Promise<boolean>>();
const mockUsePatientChartStore = vi.fn();
const mockUseSystemVisitSetting = vi.fn();
const mockCloseWorkspace = vi.fn();
const mockLaunchWorkspace2 = vi.mocked(launchWorkspace2);
const labOrderTypeUuid = '52a447d3-a64a-11e3-9aeb-50e549534c5e';

vi.mocked(useConfig<ConfigObject>).mockReturnValue(getDefaultsFromConfigSchema(configSchema) as ConfigObject);

vi.mock('@openmrs/esm-patient-common-lib', async (importOriginal) => ({
  ...(await importOriginal()),
  useStartVisitIfNeeded: () => mockStartVisitIfNeeded,
  usePatientChartStore: (patientUuid: string) => mockUsePatientChartStore(patientUuid),
  useSystemVisitSetting: () => mockUseSystemVisitSetting(),
  useOrderType: () => ({ orderType: { display: 'Test order' } }),
  getPatientChartWindowProps: (patientUuid: string) => ({ patientUuid, patient: null, visitContext: { uuid: 'new' } }),
}));

const order = createEmptyLabOrder({ label: 'Complete blood count', conceptUuid: 'cbc', synonyms: [] }, undefined, null);

function renderForm(props: Partial<React.ComponentProps<typeof AddLabOrder>> = {}) {
  return render(
    <AddLabOrder
      initialOrder={order}
      orderTypeUuid={labOrderTypeUuid}
      patient={mockPatient}
      patientUuid={mockPatient.id}
      visitContext={null}
      closeWorkspace={mockCloseWorkspace}
      {...props}
    />,
  );
}

describe('AddLabOrder without a visit', () => {
  beforeEach(() => {
    _resetOrderBasketStore();
    mockUsePatientChartStore.mockReturnValue({ patientUuid: mockPatient.id });
    mockUseSystemVisitSetting.mockReturnValue({ systemVisitEnabled: true, isLoadingSystemVisitSetting: false });
  });

  it('asks for a visit, then opens the form again with the same test and does not prompt a second time', async () => {
    mockStartVisitIfNeeded.mockResolvedValue(true);

    const { unmount } = renderForm();

    await waitFor(() =>
      expect(mockLaunchWorkspace2).toHaveBeenCalledWith(
        'add-lab-order',
        { order: { ...order, visit: null }, orderTypeUuid: labOrderTypeUuid },
        { patientUuid: mockPatient.id, patient: null, visitContext: { uuid: 'new' } },
      ),
    );
    expect(mockStartVisitIfNeeded).toHaveBeenCalledOnce();
    expect(mockCloseWorkspace).not.toHaveBeenCalled();

    // Simulate the chart relaunching the workspace with the newly started visit
    const [, reopenedProps, reopenedWindowProps] = mockLaunchWorkspace2.mock.calls[0] as [
      string,
      { order: typeof order; orderTypeUuid: string },
      { visitContext: Visit },
    ];
    unmount();
    renderForm({
      initialOrder: reopenedProps.order,
      orderTypeUuid: reopenedProps.orderTypeUuid,
      visitContext: reopenedWindowProps.visitContext,
    });

    expect(mockStartVisitIfNeeded).toHaveBeenCalledOnce();
    expect(screen.getByText('Complete blood count')).toBeInTheDocument();
  });

  it('closes the form when the clinician cancels the visit prompt', async () => {
    mockStartVisitIfNeeded.mockResolvedValue(false);

    renderForm();

    await waitFor(() => expect(mockCloseWorkspace).toHaveBeenCalledWith({ discardUnsavedChanges: true }));
    expect(mockLaunchWorkspace2).not.toHaveBeenCalled();
  });

  it('prompts only once even if re-rendered while waiting on the visit prompt', () => {
    mockStartVisitIfNeeded.mockReturnValue(new Promise(() => {}));

    const { rerender } = renderForm();
    rerender(
      <AddLabOrder
        initialOrder={order}
        orderTypeUuid={labOrderTypeUuid}
        patient={mockPatient}
        patientUuid={mockPatient.id}
        visitContext={null}
        closeWorkspace={mockCloseWorkspace}
      />,
    );

    expect(mockStartVisitIfNeeded).toHaveBeenCalledOnce();
  });

  it.each([
    [
      'the form has a visit (normal chart button or order basket launch)',
      { visitContext: { uuid: 'visit' } as Visit },
      true,
      false,
      mockPatient.id,
    ],
    [
      'the search view opens with a visit from order basket',
      { initialOrder: undefined, visitContext: { uuid: 'visit' } as Visit },
      true,
      false,
      mockPatient.id,
    ],
    ['visits are not required', {}, false, false, mockPatient.id],
    ['visit setting is still loading', {}, true, true, mockPatient.id],
    ['the chart has another patient open (the ward)', {}, true, false, null],
    [
      'a signed order is being edited',
      { initialOrder: { ...order, action: 'REVISE' as const } },
      true,
      false,
      mockPatient.id,
    ],
  ])('does not ask when %s', (_, props, systemVisitEnabled, isLoadingSystemVisitSetting, chartPatientUuid) => {
    mockUseSystemVisitSetting.mockReturnValue({ systemVisitEnabled, isLoadingSystemVisitSetting });
    mockUsePatientChartStore.mockReturnValue({ patientUuid: chartPatientUuid });

    renderForm(props);

    expect(mockStartVisitIfNeeded).not.toHaveBeenCalled();
  });

  it('saves a pre-selected lab test from the omnibar to the order basket when a visit is active', async () => {
    const user = userEvent.setup();
    const activeVisit = { uuid: 'active-visit-uuid' } as Visit;
    const { result: basketResult } = renderHook(() =>
      useOrderBasket(mockPatient, labOrderTypeUuid, ((x) => x) as unknown as PostDataPrepFunction),
    );

    renderForm({ visitContext: activeVisit });

    expect(mockStartVisitIfNeeded).not.toHaveBeenCalled();
    expect(screen.getByText('Complete blood count')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /save order/i }));

    await waitFor(() =>
      expect(basketResult.current.orders).toEqual([
        expect.objectContaining({
          action: 'NEW',
          display: 'Complete blood count',
          testType: { label: 'Complete blood count', conceptUuid: 'cbc' },
        }),
      ]),
    );
    expect(mockCloseWorkspace).toHaveBeenCalledWith({ discardUnsavedChanges: true });
  });
});
