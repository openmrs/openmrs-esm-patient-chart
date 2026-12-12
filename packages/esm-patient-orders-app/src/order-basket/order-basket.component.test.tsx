import React from 'react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type LayoutType, useSession, useConfig, useLayoutType } from '@openmrs/esm-framework';
import {
  type OrderBasketItem,
  postOrdersOnNewEncounter,
  useOrderBasket,
  useMutatePatientOrders,
} from '@openmrs/esm-patient-common-lib';
import { mockSessionDataResponse } from '__mocks__';
import { useOrderEncounterForSystemWithVisitDisabled, useProviders } from '../api/api';
import OrderBasket from './order-basket.component';

const mockUseSession = vi.mocked(useSession);
const mockUseConfig = vi.mocked(useConfig);
const mockUseLayoutType = vi.mocked(useLayoutType);
const mockUseOrderBasket = vi.mocked(useOrderBasket);
const mockUseMutatePatientOrders = vi.mocked(useMutatePatientOrders);
const mockUseOrderEncounterForSystemWithVisitDisabled = vi.mocked(useOrderEncounterForSystemWithVisitDisabled);
const mockUseProviders = vi.mocked(useProviders);
const mockPostOrdersOnNewEncounter = vi.mocked(postOrdersOnNewEncounter);

vi.mock('@openmrs/esm-patient-common-lib', async () => ({
  ...((await vi.importActual('@openmrs/esm-patient-common-lib')) as object),
  useOrderBasket: vi.fn(),
  useMutatePatientOrders: vi.fn(),
  postOrdersOnNewEncounter: vi.fn(),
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

function renderOrderBasket() {
  return render(
    <OrderBasket
      patientUuid={mockPatientUuid}
      patient={mockPatient}
      visitContext={mockVisitContext}
      closeWorkspace={mockCloseWorkspace}
      orderBasketExtensionProps={mockOrderBasketExtensionProps}
    />,
  );
}

describe('OrderBasket', () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockUseLayoutType.mockReturnValue('desktop' as LayoutType);
    mockUseConfig.mockReturnValue(defaultMockConfig);
    mockUseOrderBasket.mockReturnValue({
      orders: [],
      clearOrders: vi.fn(),
      setOrders: vi.fn(),
    } as any);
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

  it('should render without crashing when currentProvider is null', () => {
    mockUseSession.mockReturnValue({ ...mockSessionDataResponse.data, currentProvider: null } as any);

    render(
      <OrderBasket
        patientUuid={mockPatientUuid}
        patient={mockPatient}
        visitContext={mockVisitContext}
        closeWorkspace={mockCloseWorkspace}
        orderBasketExtensionProps={mockOrderBasketExtensionProps}
      />,
    );

    expect(screen.getByText('Order Basket')).toBeInTheDocument();
  });

  it('should render normally when currentProvider exists', () => {
    mockUseSession.mockReturnValue(mockSessionDataResponse.data as any);

    render(
      <OrderBasket
        patientUuid={mockPatientUuid}
        patient={mockPatient}
        visitContext={mockVisitContext}
        closeWorkspace={mockCloseWorkspace}
        orderBasketExtensionProps={mockOrderBasketExtensionProps}
      />,
    );

    expect(screen.getByText('Order Basket')).toBeInTheDocument();
  });

  describe('when something goes wrong', () => {
    const mockClearOrders = vi.fn();

    beforeEach(() => {
      mockUseSession.mockReturnValue(mockSessionDataResponse.data as any);
      mockUseOrderBasket.mockReturnValue({
        orders: [{ action: 'NEW', display: 'Aspirin' } as OrderBasketItem],
        clearOrders: mockClearOrders,
        setOrders: vi.fn(),
      } as any);
      vi.spyOn(console, 'error').mockImplementation(() => {});
    });

    it("shows the server's reason and keeps the basket when signing is forbidden", async () => {
      const user = userEvent.setup();
      mockPostOrdersOnNewEncounter.mockRejectedValue({
        responseBody: { error: { message: '[Privileges required: Add Orders]' } },
      });
      renderOrderBasket();

      await user.click(screen.getByRole('button', { name: /sign and close/i }));

      expect(await screen.findByText("Couldn't sign orders")).toBeInTheDocument();
      expect(screen.getByText('Privileges required: Add Orders')).toBeInTheDocument();
      expect(screen.queryByText('Please try launching the workspace again')).not.toBeInTheDocument();
      expect(mockCloseWorkspace).not.toHaveBeenCalled();
      expect(mockClearOrders).not.toHaveBeenCalled();
    });

    it('suggests relaunching the workspace when signing fails without a reason', async () => {
      const user = userEvent.setup();
      mockPostOrdersOnNewEncounter.mockRejectedValue(new Error('Failed to fetch'));
      renderOrderBasket();

      await user.click(screen.getByRole('button', { name: /sign and close/i }));

      expect(await screen.findByText("Couldn't sign orders")).toBeInTheDocument();
      expect(screen.getByText('Please try launching the workspace again')).toBeInTheDocument();
    });

    it('does not report a signing failure when the order encounter cannot be loaded', () => {
      mockUseOrderEncounterForSystemWithVisitDisabled.mockReturnValue({
        visitRequired: false,
        isLoading: false,
        encounterUuid: null,
        error: new Error('Failed to fetch'),
        mutate: vi.fn(),
      } as any);
      renderOrderBasket();

      expect(screen.getByText('Please try launching the workspace again')).toBeInTheDocument();
      expect(screen.queryByText("Couldn't sign orders")).not.toBeInTheDocument();
    });
  });
});
