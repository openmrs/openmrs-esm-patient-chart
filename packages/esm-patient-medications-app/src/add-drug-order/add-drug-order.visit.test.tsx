import React from 'react';
import { vi, describe, expect, it, beforeEach } from 'vitest';
import { render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { getDefaultsFromConfigSchema, launchWorkspace2, useConfig, type Visit } from '@openmrs/esm-framework';
import { type PostDataPrepFunction, useOrderBasket } from '@openmrs/esm-patient-common-lib';
import { _resetOrderBasketStore } from '@openmrs/esm-patient-common-lib/src/orders/store';
import { mockDrugSearchResultApiData } from '__mocks__';
import { mockPatient } from 'tools';
import { configSchema, type ConfigObject } from '../config-schema';
import { getTemplateOrderBasketItem } from './drug-search/drug-search.resource';
import AddDrugOrder from './add-drug-order.component';

const mockStartVisitIfNeeded = vi.fn<() => Promise<boolean>>();
const mockUsePatientChartStore = vi.fn();
const mockUseSystemVisitSetting = vi.fn();
const mockCloseWorkspace = vi.fn();
const mockLaunchWorkspace2 = vi.mocked(launchWorkspace2);

vi.mocked(useConfig<ConfigObject>).mockReturnValue(getDefaultsFromConfigSchema(configSchema) as ConfigObject);

vi.mock('@openmrs/esm-patient-common-lib', async (importOriginal) => ({
  ...(await importOriginal()),
  useStartVisitIfNeeded: () => mockStartVisitIfNeeded,
  usePatientChartStore: (patientUuid: string) => mockUsePatientChartStore(patientUuid),
  useSystemVisitSetting: () => mockUseSystemVisitSetting(),
  getPatientChartWindowProps: (patientUuid: string) => ({ patientUuid, patient: null, visitContext: { uuid: 'new' } }),
}));

vi.mock('../api', async (importOriginal) => ({
  ...(await importOriginal()),
  useMedicationOrders: () => ({ activeOrders: [], futureOrders: [], isLoading: false, error: null }),
  useRequireOutpatientQuantity: () => ({ requireOutpatientQuantity: false, isLoading: false, error: null }),
}));

vi.mock('../api/order-config', () => ({
  useOrderConfig: () => ({
    orderConfigObject: {
      drugRoutes: [],
      drugDosingUnits: [],
      drugDispensingUnits: [],
      durationUnits: [],
      orderFrequencies: [],
    },
    isLoading: false,
    error: null,
  }),
}));

const order = getTemplateOrderBasketItem(mockDrugSearchResultApiData[0], null);

function renderForm(props: Partial<React.ComponentProps<typeof AddDrugOrder>> = {}) {
  return render(
    <AddDrugOrder
      initialOrder={order}
      patient={mockPatient}
      patientUuid={mockPatient.id}
      visitContext={null}
      closeWorkspace={mockCloseWorkspace}
      {...props}
    />,
  );
}

describe('AddDrugOrder without a visit', () => {
  beforeEach(() => {
    _resetOrderBasketStore();
    mockUsePatientChartStore.mockReturnValue({ patientUuid: mockPatient.id });
    mockUseSystemVisitSetting.mockReturnValue({ systemVisitEnabled: true, isLoadingSystemVisitSetting: false });
  });

  it('asks for a visit, then opens the form again with the same drug and does not prompt a second time', async () => {
    mockStartVisitIfNeeded.mockResolvedValue(true);

    const { unmount } = renderForm();

    await waitFor(() =>
      expect(mockLaunchWorkspace2).toHaveBeenCalledWith(
        'add-drug-order',
        { order: { ...order, visit: null } },
        { patientUuid: mockPatient.id, patient: null, visitContext: { uuid: 'new' } },
      ),
    );
    expect(mockStartVisitIfNeeded).toHaveBeenCalledOnce();
    expect(mockCloseWorkspace).not.toHaveBeenCalled();

    // Simulate the chart relaunching the workspace with the newly started visit
    const [, reopenedProps, reopenedWindowProps] = mockLaunchWorkspace2.mock.calls[0] as [
      string,
      { order: typeof order },
      { visitContext: Visit },
    ];
    unmount();
    renderForm({ initialOrder: reopenedProps.order, visitContext: reopenedWindowProps.visitContext });

    expect(mockStartVisitIfNeeded).toHaveBeenCalledOnce();
    expect(screen.getByText(/Aspirin 81mg/i)).toBeInTheDocument();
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
      <AddDrugOrder
        initialOrder={order}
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

  it('saves a pre-selected drug from the omnibar to the order basket when a visit is active', async () => {
    const user = userEvent.setup();
    const activeVisit = { uuid: 'active-visit-uuid' } as Visit;
    const { result: basketResult } = renderHook(() =>
      useOrderBasket(mockPatient, 'medications', ((x) => x) as unknown as PostDataPrepFunction),
    );

    renderForm({ visitContext: activeVisit });

    expect(mockStartVisitIfNeeded).not.toHaveBeenCalled();
    expect(screen.getByText(/Aspirin 81mg/i)).toBeInTheDocument();

    await user.click(screen.getByRole('switch', { name: /free text dosage/i }));
    await user.type(screen.getByPlaceholderText(/^free text dosage$/i), '1 tab daily');
    await user.type(screen.getByRole('textbox', { name: 'Indication' }), 'Pain');
    await user.click(screen.getByRole('button', { name: /save order/i }));

    await waitFor(() =>
      expect(basketResult.current.orders).toEqual([
        expect.objectContaining({
          action: 'NEW',
          display: 'Aspirin 81mg',
          freeTextDosage: '1 tab daily',
          visit: activeVisit,
        }),
      ]),
    );
    expect(mockCloseWorkspace).toHaveBeenCalledWith({ discardUnsavedChanges: true });
  });
});
