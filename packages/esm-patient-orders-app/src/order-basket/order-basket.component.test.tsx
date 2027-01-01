import React from 'react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type LayoutType, useSession, useConfig, useLayoutType } from '@openmrs/esm-framework';
import { type OrderBasketItem, useMutatePatientOrders } from '@openmrs/esm-patient-common-lib';
import { _resetOrderBasketStore, orderBasketStore } from '@openmrs/esm-patient-common-lib/src/orders/store';
import { mockSessionDataResponse } from '__mocks__';
import { useOrderEncounterForSystemWithVisitDisabled, useProviders } from '../api/api';
import OrderBasket from './order-basket.component';

const mockUseSession = vi.mocked(useSession);
const mockUseConfig = vi.mocked(useConfig);
const mockUseLayoutType = vi.mocked(useLayoutType);
const mockUseMutatePatientOrders = vi.mocked(useMutatePatientOrders);
const mockUseOrderEncounterForSystemWithVisitDisabled = vi.mocked(useOrderEncounterForSystemWithVisitDisabled);
const mockUseProviders = vi.mocked(useProviders);

vi.mock('@openmrs/esm-patient-common-lib', async () => ({
  ...((await vi.importActual('@openmrs/esm-patient-common-lib')) as object),
  useMutatePatientOrders: vi.fn(),
}));

vi.mock('../api/api', () => ({
  useOrderEncounterForSystemWithVisitDisabled: vi.fn(),
  useProviders: vi.fn(),
}));

const mockPatientUuid = 'patient-uuid-123';
const mockPatient = {
  id: mockPatientUuid,
  resourceType: 'Patient',
} as fhir.Patient;

const mockVisitContext = {
  uuid: 'visit-uuid-123',
  visitType: { display: 'Facility Visit' },
} as any;

const mockCloseWorkspace = vi.fn(() => Promise.resolve(true));

const mockOrderBasketExtensionProps = {
  patient: mockPatient,
  launchDrugOrderForm: vi.fn(),
  launchLabOrderForm: vi.fn(),
  launchGeneralOrderForm: vi.fn(),
};

const defaultMockConfig = {
  orderTypes: [],
  orderEncounterType: 'order-encounter-type',
  ordererProviderRoles: [],
  orderLocationTagName: null,
};

describe('OrderBasket', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockUseLayoutType.mockReturnValue('desktop' as LayoutType);
    mockUseConfig.mockReturnValue(defaultMockConfig);
    _resetOrderBasketStore();
    mockUseSession.mockReturnValue(mockSessionDataResponse.data as any);
    mockUseMutatePatientOrders.mockReturnValue({
      mutate: vi.fn(),
    } as any);
    mockUseOrderEncounterForSystemWithVisitDisabled.mockReturnValue({
      visitRequired: false,
      isLoading: false,
      encounterUuid: null,
      error: null,
      mutate: vi.fn(),
    } as any);
    mockUseProviders.mockReturnValue({
      providers: [],
      isLoading: false,
      error: null,
    } as any);
  });

  const medication: OrderBasketItem = { action: 'DISCONTINUE', display: 'Aspirin', visit: null };
  const lab: OrderBasketItem = { action: 'NEW', display: 'Blood count', visit: null };

  function renderBasket() {
    return render(
      <React.StrictMode>
        <OrderBasket
          patientUuid={mockPatientUuid}
          patient={mockPatient}
          visitContext={mockVisitContext}
          closeWorkspace={mockCloseWorkspace}
          orderBasketExtensionProps={mockOrderBasketExtensionProps}
        />
      </React.StrictMode>,
    );
  }

  it('should render without crashing when currentProvider is null', () => {
    mockUseSession.mockReturnValue({ ...mockSessionDataResponse.data, currentProvider: null } as any);

    renderBasket();

    expect(screen.getByText('Order Basket')).toBeInTheDocument();
  });

  it('should render normally when currentProvider exists', () => {
    renderBasket();

    expect(screen.getByText('Order Basket')).toBeInTheDocument();
  });

  it('clears pending orders for only the current patient when the framework closes the basket', () => {
    const otherPatient = { medications: [medication] };
    orderBasketStore.setState({ items: { [mockPatientUuid]: { medications: [medication] }, otherPatient } });
    const { unmount } = renderBasket();
    expect(orderBasketStore.getState().items[mockPatientUuid].medications).toEqual([medication]);

    act(() => {
      orderBasketStore.setState({
        items: { [mockPatientUuid]: { medications: [medication], labs: [lab] }, otherPatient },
      });
    });
    expect(orderBasketStore.getState().items[mockPatientUuid].labs).toEqual([lab]);

    unmount();

    expect(orderBasketStore.getState().items).toEqual({
      [mockPatientUuid]: { medications: [], labs: [] },
      otherPatient,
    });
  });

  it('leaves orders added immediately after closing the basket intact', () => {
    vi.useFakeTimers();
    try {
      orderBasketStore.setState({ items: { [mockPatientUuid]: { medications: [medication] } } });
      const { unmount } = renderBasket();
      unmount();

      orderBasketStore.setState({ items: { [mockPatientUuid]: { labs: [lab] } } });
      vi.runAllTimers();

      expect(orderBasketStore.getState().items[mockPatientUuid].labs).toEqual([lab]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps pending orders if the user declines to discard and clears them on a later header close', async () => {
    const user = userEvent.setup();
    mockCloseWorkspace.mockResolvedValueOnce(false);
    orderBasketStore.setState({ items: { [mockPatientUuid]: { medications: [medication] } } });
    const { unmount } = renderBasket();

    await user.click(screen.getByRole('button', { name: /cancel/i }));
    expect(orderBasketStore.getState().items[mockPatientUuid].medications).toEqual([medication]);

    unmount();
    expect(orderBasketStore.getState().items[mockPatientUuid].medications).toEqual([]);
  });

  it('clears orders only once when the user confirms Cancel', async () => {
    const user = userEvent.setup();
    orderBasketStore.setState({ items: { [mockPatientUuid]: { medications: [medication] } } });
    const { unmount } = renderBasket();

    await user.click(screen.getByRole('button', { name: /cancel/i }));
    const afterCancel = orderBasketStore.getState().items;
    expect(afterCancel[mockPatientUuid].medications).toEqual([]);

    unmount();
    expect(orderBasketStore.getState().items).toBe(afterCancel);
  });
});
