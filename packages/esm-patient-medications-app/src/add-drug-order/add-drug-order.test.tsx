/**
 * @vitest-environment jsdom
 *
 * happy-dom's `Date` instances do not satisfy `instanceof Date` against
 * the host realm's `Date` constructor, which breaks `expect.any(Date)`
 * matchers on order payloads built with `new Date()` in production code.
 */
/* eslint-disable testing-library/no-node-access */
import { vi, describe, expect, test, beforeEach } from 'vitest';
import React from 'react';
import userEvent from '@testing-library/user-event';
import { act, screen, render, within, renderHook, waitFor } from '@testing-library/react';
import { getByTextWithMarkup, mockPatient } from 'tools';
import {
  mockDrugSearchResultApiData,
  mockDrugOrderTemplateApiData,
  mockPatientDrugOrdersApiData,
  mockSessionDataResponse,
} from '__mocks__';
import { getTemplateOrderBasketItem, useDrugSearch, useDrugTemplate } from './drug-search/drug-search.resource';
import {
  ExtensionSlot,
  UserHasAccess,
  getDefaultsFromConfigSchema,
  useConfig,
  useSession,
} from '@openmrs/esm-framework';
import { configSchema, type ConfigObject } from '../config-schema';
import { buildMedicationOrder } from '../api/api';
import {
  type DrugOrderBasketItem,
  type Order,
  type OrderBasketItem,
  type PostDataPrepFunction,
  useOrderBasket,
} from '@openmrs/esm-patient-common-lib';
import { _resetOrderBasketStore } from '@openmrs/esm-patient-common-lib/src/orders/store';
import AddDrugOrderWorkspace from './add-drug-order.workspace';

const mockCloseWorkspace = vi.fn();
const mockUseConfig = vi.mocked(useConfig<ConfigObject>);
const mockUseSession = vi.mocked(useSession);
const mockUseDrugSearch = vi.mocked(useDrugSearch);
const mockUseDrugTemplate = vi.mocked(useDrugTemplate);
const mockExtensionSlot = vi.mocked(ExtensionSlot);
const mockUserHasAccess = vi.mocked(UserHasAccess);
const mockUseMedicationOrders = vi.fn();
const mockUseRequireOutpatientQuantity = vi.fn();
const mockPostOrder = vi.fn();

mockUseConfig.mockReturnValue(getDefaultsFromConfigSchema(configSchema) as ConfigObject);
mockUseSession.mockReturnValue(mockSessionDataResponse.data);
mockExtensionSlot.mockImplementation(() => null);
mockUserHasAccess.mockImplementation(({ children }) => <>{children}</>);

vi.mock('./drug-search/drug-search.resource', async () => ({
  ...((await vi.importActual('./drug-search/drug-search.resource')) as object),
  useDrugSearch: vi.fn(),
  useDrugTemplate: vi.fn(),
}));

vi.mock('@openmrs/esm-patient-common-lib', async () => ({
  ...((await vi.importActual('@openmrs/esm-patient-common-lib')) as object),
  postOrder: (...args: Array<unknown>) => mockPostOrder(...args),
}));

vi.mock('../api', async () => ({
  ...((await vi.importActual('../api')) as object),
  useMedicationOrders: () => mockUseMedicationOrders(),
  useRequireOutpatientQuantity: () => mockUseRequireOutpatientQuantity(),
}));

describe('AddDrugOrderWorkspace drug search', () => {
  beforeEach(() => {
    _resetOrderBasketStore();

    mockUseDrugSearch.mockImplementation(() => ({
      isLoading: false,
      drugs: mockDrugSearchResultApiData,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    }));

    mockUseDrugTemplate.mockImplementation((drugUuid) => ({
      templates: mockDrugOrderTemplateApiData[drugUuid] ?? [],
      isLoading: false,
      error: null,
    }));

    // Supply the required response structure for useMedicationOrders
    mockUseMedicationOrders.mockReturnValue({
      futureOrders: [],
      activeOrders: [],
      pastOrders: [],
      error: null,
      isLoading: false,
      isValidating: false,
    });

    mockUseRequireOutpatientQuantity.mockReturnValue({
      requireOutpatientQuantity: false,
      error: null,
      isLoading: false,
    });
  });

  test('looks ok', async () => {
    const user = userEvent.setup();

    renderAddDrugOrderWorkspace();

    await user.type(screen.getByRole('searchbox'), 'Aspirin');
    await screen.findAllByRole('listitem');
    expect(screen.getAllByRole('listitem').length).toEqual(3);

    // Annotates results with dosing info if an order-template was found.
    const aspirin81 = getByTextWithMarkup(/Aspirin 81mg/i);
    expect(aspirin81).toBeInTheDocument();
    expect(aspirin81.closest('[role="listitem"]')).toHaveTextContent(/Aspirin.*81mg.*tablet.*twice daily.*oral/i);

    // Only displays drug name for results without a matching order template
    const aspirin325 = getByTextWithMarkup(/Aspirin 325mg/i);
    expect(aspirin325).toBeInTheDocument();
    expect(aspirin325.closest('[role="listitem"]')).toHaveTextContent(/Aspirin.*325mg.*tablet/i);
    const asprin162 = screen.getByText(/Aspirin 162.5mg/i);
    expect(asprin162).toBeInTheDocument();
    expect(asprin162.closest('[role="listitem"]')).toHaveTextContent(/Aspirin.*162.5mg.*tablet/i);
  });

  test('pre-fills the search and shows results when an initial search term is provided', async () => {
    renderAddDrugOrderWorkspace('Aspirin');

    expect(screen.getByRole('searchbox')).toHaveValue('Aspirin');
    expect(await screen.findAllByRole('listitem')).toHaveLength(3);
    expect(mockUseDrugSearch).toHaveBeenCalledWith('Aspirin');
  });

  test('shows a visual cue and disables actions if the medication is already prescribed', async () => {
    mockUseMedicationOrders.mockReturnValue({
      futureOrders: [],
      activeOrders: [mockPatientDrugOrdersApiData[0]],
      pastOrders: [],
      error: null,
      isLoading: false,
      isValidating: false,
    });

    const user = userEvent.setup();

    renderAddDrugOrderWorkspace();

    await user.type(screen.getByRole('searchbox'), 'Aspirin');
    expect(screen.getAllByRole('listitem').length).toEqual(3);
    const aspirin162Div = getByTextWithMarkup(/Aspirin 162.5mg/i).closest('[role="listitem"]') as HTMLElement;
    expect(aspirin162Div).toHaveTextContent(/Already prescribed/i);
    expect(within(aspirin162Div).getByRole('button', { name: /Add to basket/i })).toBeDisabled();
    expect(within(aspirin162Div).getByRole('button', { name: /Order form/i })).toBeDisabled();
  });

  test('shows a visual cue and disables actions if the medication is already scheduled for later', async () => {
    mockUseMedicationOrders.mockReturnValue({
      futureOrders: [mockPatientDrugOrdersApiData[0]],
      activeOrders: [],
      pastOrders: [],
      error: null,
      isLoading: false,
      isValidating: false,
    });

    const user = userEvent.setup();

    renderAddDrugOrderWorkspace();

    await user.type(screen.getByRole('searchbox'), 'Aspirin');
    expect(screen.getAllByRole('listitem').length).toEqual(3);
    const aspirin162Div = getByTextWithMarkup(/Aspirin 162.5mg/i).closest('[role="listitem"]') as HTMLElement;
    expect(aspirin162Div).toHaveTextContent(/Already prescribed/i);
    expect(within(aspirin162Div).getByRole('button', { name: /Add to basket/i })).toBeDisabled();
    expect(within(aspirin162Div).getByRole('button', { name: /Order form/i })).toBeDisabled();
  });

  test('can add items directly to the basket', async () => {
    const user = userEvent.setup();

    renderAddDrugOrderWorkspace();

    await user.type(screen.getByRole('searchbox'), 'Aspirin');
    const { result: hookResult } = renderHook(() =>
      useOrderBasket(mockPatient, 'medications', ((x) => x) as unknown as PostDataPrepFunction),
    );

    const aspirin325Div = getByTextWithMarkup(/Aspirin 325mg/i).closest('[role="listitem"]') as HTMLElement;
    const aspirin325AddButton = within(aspirin325Div).getByText(/Add to basket/i);
    await user.click(aspirin325AddButton);

    const { daysDurationUnit } = getDefaultsFromConfigSchema(configSchema) as ConfigObject;
    expect(hookResult.current.orders).toEqual([
      expect.objectContaining({
        ...getTemplateOrderBasketItem(mockDrugSearchResultApiData[2], null, daysDurationUnit),
        isOrderIncomplete: true,
      }),
    ]);
    expect(mockCloseWorkspace).toHaveBeenCalled();
  });

  test('can open the drug form ', async () => {
    const user = userEvent.setup();

    renderAddDrugOrderWorkspace();

    await user.type(screen.getByRole('searchbox'), 'Aspirin');
    const aspirin81Div = getByTextWithMarkup(/Aspirin 81mg/i).closest('[role="listitem"]') as HTMLElement;
    const aspirin81OpenFormButton = within(aspirin81Div).getByText(/Order form/i);
    await user.click(aspirin81OpenFormButton);

    expect(screen.getByText(/Order Form/i)).toBeInTheDocument();
  });

  test('can open an item in the medication form and on saving, it should add the order in the order basket store', async () => {
    const user = userEvent.setup();

    renderAddDrugOrderWorkspace();

    const { result: hookResult } = renderHook(() =>
      useOrderBasket(mockPatient, 'medications', ((x) => x) as unknown as PostDataPrepFunction),
    );
    await user.type(screen.getByRole('searchbox'), 'Aspirin');
    const aspirin81Div = getByTextWithMarkup(/Aspirin 81mg/i).closest('[role="listitem"]') as HTMLElement;
    const openFormButton = within(aspirin81Div).getByText(/Order form/i);
    await user.click(openFormButton);

    expect(screen.getByText(/Order Form/i)).toBeInTheDocument();
    const indicationField = screen.getByRole('textbox', { name: 'Indication' });
    await user.type(indicationField, 'Hypertension');
    const saveFormButton = screen.getByText(/Save order/i);
    await user.click(saveFormButton);

    await waitFor(() =>
      expect(hookResult.current.orders).toEqual([
        expect.objectContaining({
          ...getTemplateOrderBasketItem(
            mockDrugSearchResultApiData[0],
            null,
            (getDefaultsFromConfigSchema(configSchema) as ConfigObject).daysDurationUnit,
            mockDrugOrderTemplateApiData[mockDrugSearchResultApiData[0].uuid][0],
          ),
          freeTextDosage: null,
          scheduledDate: undefined,
          indication: 'Hypertension',
        }),
      ]),
    );
  });

  test('discarding a new order returns to drug search', async () => {
    const user = userEvent.setup();

    renderAddDrugOrderWorkspace();

    await user.type(screen.getByRole('searchbox'), 'Aspirin');
    const aspirin81Div = getByTextWithMarkup(/Aspirin 81mg/i).closest('[role="listitem"]') as HTMLElement;
    await user.click(within(aspirin81Div).getByText(/Order form/i));

    expect(screen.getByText(/Order Form/i)).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();

    await user.click(screen.getByText(/Discard/i));

    expect(screen.getByRole('searchbox')).toBeInTheDocument();
    expect(mockCloseWorkspace).not.toHaveBeenCalled();
  });

  test('preserves search term when navigating back from order form', async () => {
    const user = userEvent.setup();

    renderAddDrugOrderWorkspace();

    await user.type(screen.getByRole('searchbox'), 'Aspirin');
    const aspirin81Div = getByTextWithMarkup(/Aspirin 81mg/i).closest('[role="listitem"]') as HTMLElement;
    await user.click(within(aspirin81Div).getByText(/Order form/i));

    expect(screen.getByText(/Order Form/i)).toBeInTheDocument();

    await user.click(screen.getByText(/Discard/i));

    expect(screen.getByRole('searchbox')).toHaveValue('Aspirin');
  });

  test('shows a validation error when dose is 0', async () => {
    const user = userEvent.setup();

    renderAddDrugOrderWorkspace();

    await user.type(screen.getByRole('searchbox'), 'Aspirin');
    const aspirin81Div = getByTextWithMarkup(/Aspirin 81mg/i).closest('[role="listitem"]') as HTMLElement;
    await user.click(within(aspirin81Div).getByText(/Order form/i));

    expect(screen.getByText(/Order Form/i)).toBeInTheDocument();

    // Clear the pre-filled dose value and enter 0
    const doseInput = screen.getByRole('spinbutton', { name: /dose/i });
    await user.clear(doseInput);
    await user.type(doseInput, '0');
    await user.click(screen.getByText(/Save order/i));

    expect(await screen.findByText(/dose must be greater than 0/i)).toBeInTheDocument();
  });

  test('modifying an active order keeps the other unsigned orders in the order basket', async () => {
    const user = userEvent.setup();
    mockPostOrder.mockResolvedValue({ ok: true });

    const activeOrder = mockPatientDrugOrdersApiData[0] as unknown as Order;
    const labOrder = { action: 'NEW', display: 'Haemoglobin', uuid: 'haemoglobin-uuid' } as OrderBasketItem;
    // A pending change to the same active order, which the modification replaces
    const staleItem = buildMedicationOrder(activeOrder, 'DISCONTINUE');

    const identity = ((x) => x) as unknown as PostDataPrepFunction;
    const { result: labs } = renderHook(() => useOrderBasket(mockPatient, 'testorders', identity));
    const { result: medications } = renderHook(() => useOrderBasket(mockPatient, 'medications', identity));
    const { result: basket } = renderHook(() => useOrderBasket(mockPatient));
    act(() => {
      labs.current.setOrders([labOrder]);
      medications.current.setOrders([staleItem]);
    });
    expect(basket.current.orders).toHaveLength(2);

    renderAddDrugOrderWorkspace(undefined, buildMedicationOrder(activeOrder, 'REVISE'));
    await user.click(screen.getByText(/Save order/i));

    await waitFor(() => expect(mockCloseWorkspace).toHaveBeenCalled());
    expect(mockPostOrder).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'REVISE', previousOrder: activeOrder.uuid }),
    );
    expect(basket.current.orders).toEqual([labOrder]);
  });
});

function renderAddDrugOrderWorkspace(initialSearchTerm?: string, order: DrugOrderBasketItem = null) {
  render(
    <AddDrugOrderWorkspace
      workspaceProps={{
        order,
        orderToEditOrdererUuid: null,
        initialSearchTerm,
      }}
      groupProps={{}}
      workspaceName={''}
      launchChildWorkspace={vi.fn()}
      closeWorkspace={mockCloseWorkspace}
      windowProps={{
        patientUuid: mockPatient.id,
        patient: mockPatient,
        visitContext: null,
      }}
      windowName={''}
      isRootWorkspace={false}
      showActionMenu={false}
    />,
  );
}
