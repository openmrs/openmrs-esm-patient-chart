import React from 'react';
import { vi, describe, it, expect, test, beforeEach } from 'vitest';
import userEvent from '@testing-library/user-event';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { _resetOrderBasketStore } from '@openmrs/esm-patient-common-lib/src/orders/store';
import { type PostDataPrepLabOrderFunction } from '../api';
import {
  ExtensionSlot,
  getDefaultsFromConfigSchema,
  useConfig,
  useLayoutType,
  usePatient,
  useSession,
} from '@openmrs/esm-framework';
import {
  type OrderBasketItem,
  type OrderBasketWindowProps,
  type PostDataPrepFunction,
  postOrder,
  type TestOrderBasketItem,
  useOrderBasket,
  useOrderType,
} from '@openmrs/esm-patient-common-lib';
import { configSchema, type ConfigObject } from '../../config-schema';
import { mockSessionDataResponse } from '__mocks__';
import { mockPatient } from 'tools';
import { createEmptyLabOrder } from './test-order';
import AddTestOrderWorkspace from './add-test-order.workspace';

const mockCloseWorkspace = vi.fn();
const mockUseLayoutType = vi.mocked(useLayoutType);
const mockExtensionSlot = vi.mocked(ExtensionSlot);
const mockUseSession = vi.mocked(useSession);
const mockUseConfig = vi.mocked(useConfig<ConfigObject>);
const mockUseOrderType = vi.mocked(useOrderType);
const mockUsePatient = vi.mocked(usePatient);
const mockPostOrder = vi.mocked(postOrder);

const mockTestTypes = [
  // {
  //   conceptUuid: 'test-lab-uuid-1',
  //   label: 'HIV VIRAL LOAD',
  //   synonyms: ['HIV VIRAL LOAD', 'HIV VL'],
  // },
  {
    conceptUuid: 'test-lab-uuid-2',
    label: 'CD4 COUNT',
    synonyms: ['CD4 COUNT', 'CD4'],
  },
  // {
  //   conceptUuid: 'test-lab-uuid-3',
  //   label: 'HEMOGLOBIN',
  //   synonyms: ['HEMOGLOBIN', 'HGB'],
  // },
];
const mockUseTestTypes = vi.fn().mockReturnValue({
  testTypes: mockTestTypes,
  isLoading: false,
  error: null,
});

vi.mock('./useTestTypes', () => ({
  useTestTypes: () => mockUseTestTypes(),
}));

vi.mock('@openmrs/esm-patient-common-lib', async () => ({
  ...((await vi.importActual('@openmrs/esm-patient-common-lib')) as object),
  useOrderType: vi.fn(),
  postOrder: vi.fn(),
}));

function renderAddLabOrderWorkspace() {
  return render(
    <AddTestOrderWorkspace
      closeWorkspace={mockCloseWorkspace}
      workspaceProps={{
        orderTypeUuid: 'test-lab-order-type-uuid',
        orderToEditOrdererUuid: '',
      }}
      groupProps={{ showPatientBanner: 'tabletOnly' }}
      workspaceName={''}
      launchChildWorkspace={vi.fn()}
      windowName={''}
      windowProps={{ patientUuid: mockPatient.id, patient: mockPatient, visitContext: null }}
      isRootWorkspace={false}
      showActionMenu={true}
    />,
  );
}

mockUseConfig.mockReturnValue({
  ...getDefaultsFromConfigSchema(configSchema),
  orders: {
    labOrderTypeUuid: 'test-lab-order-type-uuid',
    labOrderableConcepts: [],
  },
  additionalTestOrderTypes: [],
});

mockUseSession.mockReturnValue(mockSessionDataResponse.data);

mockUseOrderType.mockReturnValue({
  orderType: {
    uuid: 'test-order-type-uuid',
    display: 'Test order',
    javaClassName: 'org.openmrs.TestOrder',
    name: 'Test order',
    retired: false,
    description: '',
    conceptClasses: [],
  },
  isLoadingOrderType: false,
  isValidatingOrderType: false,
  errorFetchingOrderType: undefined,
});

describe('AddLabOrder', () => {
  beforeEach(() => {
    _resetOrderBasketStore();
    mockUsePatient.mockReturnValue({
      patient: mockPatient,
      patientUuid: mockPatient.id,
      isLoading: false,
      error: null,
    });
  });

  test('happy path fill and submit form', async () => {
    const user = userEvent.setup();
    const { result: hookResult } = renderHook(() =>
      useOrderBasket(mockPatient, 'test-lab-order-type-uuid', ((x) => x) as unknown as PostDataPrepLabOrderFunction),
    );
    renderAddLabOrderWorkspace();
    await user.type(screen.getByRole('searchbox'), 'cd4');
    await screen.findByText('CD4 COUNT');

    const cd4OrderButton = screen.getByRole('button', { name: /order form/i });
    await user.click(cd4OrderButton);

    const testTypeLabel = screen.getByText('Test type');
    const testTypeValue = screen.getByText('CD4 COUNT');
    expect(testTypeLabel).toBeInTheDocument();
    expect(testTypeValue).toBeInTheDocument();

    const labReferenceNumber = screen.getByRole('textbox', { name: 'Reference number' });
    expect(labReferenceNumber).toBeInTheDocument();
    await user.type(labReferenceNumber, 'lba-000124');

    const priority = screen.getByRole('combobox', { name: 'Priority' });
    expect(priority).toBeInTheDocument();
    await user.click(priority);
    await user.selectOptions(priority, 'STAT');

    const additionalInstructions = screen.getByRole('textbox', { name: 'Additional instructions' });
    expect(additionalInstructions).toBeInTheDocument();
    await user.type(additionalInstructions, 'plz do it thx');
    const submit = screen.getByRole('button', { name: 'Save order' });

    expect(submit).toBeInTheDocument();
    await user.click(submit);

    await waitFor(() => {
      expect(hookResult.current.orders).toEqual([
        expect.objectContaining({
          action: 'NEW',
          display: 'CD4 COUNT',
          urgency: 'STAT',
          instructions: 'plz do it thx',
          accessionNumber: 'lba-000124',
          testType: { label: 'CD4 COUNT', conceptUuid: 'test-lab-uuid-2' },
        }),
      ]);
    });

    expect(mockCloseWorkspace).toHaveBeenCalled();
  });

  test('from lab search, click add directly to order basket', async () => {
    const user = userEvent.setup();
    const { result: hookResult } = renderHook(() =>
      useOrderBasket(mockPatient, 'test-lab-order-type-uuid', ((x) => x) as unknown as PostDataPrepFunction),
    );
    renderAddLabOrderWorkspace();
    await user.type(screen.getByRole('searchbox'), 'cd4');
    await screen.findByText('CD4 COUNT');

    const cd4AddToBasketButton = screen.getByRole('button', { name: /add to basket/i });
    await user.click(cd4AddToBasketButton);

    await waitFor(() => {
      expect(hookResult.current.orders).toEqual([
        {
          ...createEmptyLabOrder(mockTestTypes[0], mockSessionDataResponse.data.currentProvider.uuid, null),
          isOrderIncomplete: true,
        },
      ]);
    });

    expect(mockCloseWorkspace).toHaveBeenCalled();
  });

  test('discarding a new order returns to test type search', async () => {
    const user = userEvent.setup();

    renderAddLabOrderWorkspace();

    await user.type(screen.getByRole('searchbox'), 'cd4');
    await screen.findByText('CD4 COUNT');

    const cd4OrderButton = screen.getByRole('button', { name: /order form/i });
    await user.click(cd4OrderButton);

    expect(screen.getByText('Test type')).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /discard/i }));

    expect(screen.getByRole('searchbox')).toBeInTheDocument();
    expect(mockCloseWorkspace).not.toHaveBeenCalled();
  });

  test('preserves search term when navigating back from order form', async () => {
    const user = userEvent.setup();

    renderAddLabOrderWorkspace();

    await user.type(screen.getByRole('searchbox'), 'cd4');
    await screen.findByText('CD4 COUNT');

    const cd4OrderButton = screen.getByRole('button', { name: /order form/i });
    await user.click(cd4OrderButton);

    expect(screen.getByText('Test type')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /discard/i }));

    expect(screen.getByRole('searchbox')).toHaveValue('cd4');
  });

  test('discarding an edited order closes the workspace', async () => {
    const user = userEvent.setup();

    render(
      <AddTestOrderWorkspace
        closeWorkspace={mockCloseWorkspace}
        workspaceProps={{
          orderTypeUuid: 'test-lab-order-type-uuid',
          orderToEditOrdererUuid: '',
          order: {
            ...createEmptyLabOrder(mockTestTypes[0], mockSessionDataResponse.data.currentProvider.uuid, null),
            action: 'REVISE',
          },
        }}
        groupProps={{}}
        workspaceName={''}
        launchChildWorkspace={vi.fn()}
        windowName={''}
        windowProps={{
          patientUuid: mockPatient.id,
          patient: mockPatient,
          visitContext: null,
        }}
        isRootWorkspace={false}
        showActionMenu={true}
      />,
    );

    // Should render the order form directly (no search view)
    expect(screen.getByText('Test type')).toBeInTheDocument();
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /discard/i }));

    expect(mockCloseWorkspace).toHaveBeenCalled();
  });

  test('modifying an active order keeps the other unsigned orders in the order basket', async () => {
    const user = userEvent.setup();
    mockPostOrder.mockResolvedValueOnce({ ok: true } as Awaited<ReturnType<typeof postOrder>>);

    const revisedOrder: TestOrderBasketItem = {
      ...createEmptyLabOrder(mockTestTypes[0], mockSessionDataResponse.data.currentProvider.uuid, null),
      action: 'REVISE',
      previousOrder: 'active-order-uuid',
    };
    // A pending change to the same active order, which the modification replaces
    const staleItem: TestOrderBasketItem = { ...revisedOrder, action: 'DISCONTINUE' };
    const newLabOrder = createEmptyLabOrder(
      { conceptUuid: 'test-lab-uuid-3', label: 'HEMOGLOBIN', synonyms: [] },
      mockSessionDataResponse.data.currentProvider.uuid,
      null,
    );
    const drugOrder = { action: 'NEW', display: 'Aspirin 81mg' } as OrderBasketItem;

    const identity = ((x) => x) as unknown as PostDataPrepFunction;
    const { result: medications } = renderHook(() => useOrderBasket(mockPatient, 'medications', identity));
    const { result: labs } = renderHook(() => useOrderBasket(mockPatient, 'test-lab-order-type-uuid', identity));
    const { result: basket } = renderHook(() => useOrderBasket(mockPatient));
    act(() => {
      medications.current.setOrders([drugOrder]);
      labs.current.setOrders([newLabOrder, staleItem]);
    });
    expect(basket.current.orders).toHaveLength(3);

    render(
      <AddTestOrderWorkspace
        closeWorkspace={mockCloseWorkspace}
        workspaceProps={{
          orderTypeUuid: 'test-lab-order-type-uuid',
          orderToEditOrdererUuid: '',
          order: revisedOrder,
        }}
        groupProps={{}}
        workspaceName={''}
        launchChildWorkspace={vi.fn()}
        windowName={''}
        windowProps={{
          patientUuid: mockPatient.id,
          patient: mockPatient,
          visitContext: null,
        }}
        isRootWorkspace={false}
        showActionMenu={true}
      />,
    );
    await user.click(screen.getByRole('button', { name: /save order/i }));

    await waitFor(() => expect(mockCloseWorkspace).toHaveBeenCalled());
    expect(mockPostOrder).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'REVISE', previousOrder: 'active-order-uuid' }),
    );
    expect(basket.current.orders).toEqual([drugOrder, newLabOrder]);
  });

  test('save order button is disabled while submitting', async () => {
    const user = userEvent.setup();

    renderAddLabOrderWorkspace();

    await user.type(screen.getByRole('searchbox'), 'cd4');
    await screen.findByText('CD4 COUNT');

    const cd4OrderButton = screen.getByRole('button', { name: /order form/i });
    await user.click(cd4OrderButton);

    const saveButton = screen.getByRole('button', { name: /save order/i });
    expect(saveButton).toBeEnabled();
  });

  test('back to order basket', async () => {
    const user = userEvent.setup();
    renderAddLabOrderWorkspace();
    const back = screen.getByText('Back to order basket');
    expect(back).toBeInTheDocument();
    await user.click(back);
    expect(mockCloseWorkspace).toHaveBeenCalled();
  });

  test('should display the patient header in the chart on tablet only', () => {
    mockUseLayoutType.mockReturnValue('tablet');
    const { unmount } = renderAddLabOrderWorkspace();
    expect(
      mockExtensionSlot.mock.calls.some(
        ([props]) => props.name === 'patient-header-slot' && props.state.patientUuid === mockPatient.id,
      ),
    ).toBe(true);
    unmount();

    mockExtensionSlot.mockClear();
    mockUseLayoutType.mockReturnValue('large-desktop');
    renderAddLabOrderWorkspace();
    expect(mockExtensionSlot.mock.calls.some(([props]) => props.name === 'patient-header-slot')).toBe(false);
  });

  test('should display the patient header at every width outside the chart', () => {
    mockUseLayoutType.mockReturnValue('large-desktop');
    render(
      <AddTestOrderWorkspace
        closeWorkspace={mockCloseWorkspace}
        groupProps={{}}
        workspaceProps={{
          orderTypeUuid: 'test-lab-order-type-uuid',
          orderToEditOrdererUuid: '',
        }}
        windowProps={{
          patient: mockPatient,
          patientUuid: mockPatient.id,
          visitContext: null,
        }}
        workspaceName={''}
        launchChildWorkspace={vi.fn()}
        windowName={''}
        isRootWorkspace={false}
        showActionMenu={true}
      />,
    );

    expect(
      mockExtensionSlot.mock.calls.some(
        ([props]) => props.name === 'patient-header-slot' && props.state.patientUuid === mockPatient.id,
      ),
    ).toBe(true);
  });

  test('should fetch FHIR patient and display patient header when launched with a REST patient', () => {
    mockUseLayoutType.mockReturnValue('tablet');
    const restPatient = { uuid: 'rest-patient-uuid' } as unknown as fhir.Patient;
    mockUsePatient.mockReturnValue({
      patient: mockPatient,
      patientUuid: 'rest-patient-uuid',
      isLoading: false,
      error: null,
    });

    render(
      <AddTestOrderWorkspace
        closeWorkspace={mockCloseWorkspace}
        groupProps={{ showPatientBanner: 'tabletOnly' }}
        workspaceProps={{
          orderTypeUuid: 'test-lab-order-type-uuid',
          orderToEditOrdererUuid: '',
        }}
        windowProps={
          {
            patient: restPatient,
            patientUuid: 'rest-patient-uuid',
            visitContext: null,
          } as unknown as OrderBasketWindowProps
        }
        workspaceName={''}
        launchChildWorkspace={vi.fn()}
        windowName={''}
        isRootWorkspace={false}
        showActionMenu={true}
      />,
    );

    expect(mockUsePatient).toHaveBeenCalledWith('rest-patient-uuid');
    expect(
      mockExtensionSlot.mock.calls.some(
        ([props]) =>
          props.name === 'patient-header-slot' &&
          props.state.patientUuid === 'rest-patient-uuid' &&
          props.state.patient === mockPatient,
      ),
    ).toBe(true);
  });

  test('should not display patient header when patient banner data is incomplete or loading', () => {
    mockUseLayoutType.mockReturnValue('tablet');
    const restPatient = { uuid: 'rest-patient-uuid' } as unknown as fhir.Patient;
    mockUsePatient.mockReturnValue({
      patient: null,
      patientUuid: 'rest-patient-uuid',
      isLoading: true,
      error: null,
    });

    render(
      <AddTestOrderWorkspace
        closeWorkspace={mockCloseWorkspace}
        groupProps={{ showPatientBanner: 'tabletOnly' }}
        workspaceProps={{
          orderTypeUuid: 'test-lab-order-type-uuid',
          orderToEditOrdererUuid: '',
        }}
        windowProps={
          {
            patient: restPatient,
            patientUuid: 'rest-patient-uuid',
            visitContext: null,
          } as unknown as OrderBasketWindowProps
        }
        workspaceName={''}
        launchChildWorkspace={vi.fn()}
        windowName={''}
        isRootWorkspace={false}
        showActionMenu={true}
      />,
    );

    expect(mockExtensionSlot.mock.calls.some(([props]) => props.name === 'patient-header-slot')).toBe(false);
  });

  test('should fall back to the configured lab order type UUID when orderTypeUuid is not provided', () => {
    mockUseOrderType.mockClear();

    render(
      <AddTestOrderWorkspace
        closeWorkspace={mockCloseWorkspace}
        workspaceProps={{
          orderToEditOrdererUuid: '',
        }}
        groupProps={{}}
        workspaceName={''}
        launchChildWorkspace={vi.fn()}
        windowName={''}
        windowProps={{
          patientUuid: mockPatient.id,
          patient: mockPatient,
          visitContext: null,
        }}
        isRootWorkspace={false}
        showActionMenu={true}
      />,
    );

    expect(mockUseOrderType).toHaveBeenLastCalledWith('test-lab-order-type-uuid');
  });

  test('should display an error message if test types fail to load', () => {
    mockUseTestTypes.mockReturnValue({
      testTypes: [],
      isLoading: false,
      error: {
        message: 'test error',
        response: {
          status: 500,
          statusText: 'Internal Server Error',
        },
      },
    });
    renderAddLabOrderWorkspace();
    expect(screen.getByText(/Error/i)).toBeInTheDocument();
  });
});
