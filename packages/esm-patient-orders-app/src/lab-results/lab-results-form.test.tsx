/**
 * @vitest-environment jsdom
 *
 * The form-submit flow under test does not fire its callback under happy-dom
 * (likely a DOM-event-dispatch divergence). Run this file under jsdom.
 */
import React from 'react';
import { vi, describe, expect, test, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  ExtensionSlot,
  getDefaultsFromConfigSchema,
  OpenmrsDatePicker,
  showSnackbar,
  useConfig,
  useFeatureFlag,
  useLayoutType,
  usePatient,
  type Workspace2DefinitionProps,
} from '@openmrs/esm-framework';
import {
  useOrderConceptsByUuids,
  useLabEncounter,
  useObservation,
  type LabOrderConcept,
  updateOrderResult,
  type Datatype,
  useCompletedLabResultsArray,
  completeOrderWithSavedResults,
  fetchSavedLabResults,
  updateObservation,
} from './lab-results.resource';
import LabResultsForm, { type LabResultsFormProps } from './lab-results-form.workspace';
import {
  type PatientWorkspaceWindowProps,
  type SharedWorkspaceGroupProps,
  type Order,
  type TestOrderBasketItem,
  useOrderBasket,
} from '@openmrs/esm-patient-common-lib';
import { configSchema, type ConfigObject } from '../config-schema';
import { type Encounter, type Observation } from '../types/encounter';
import { mockPatient } from 'tools';

const mockExtensionSlot = vi.mocked(ExtensionSlot);
const mockUsePatient = vi.mocked(usePatient);
const mockUseLayoutType = vi.mocked(useLayoutType);
const mockUseOrderConceptByUuids = vi.mocked(useOrderConceptsByUuids);
const mockUseLabEncounter = vi.mocked(useLabEncounter);
const mockUseObservation = vi.mocked(useObservation);
const mockUseCompletedLabResultsArray = vi.mocked(useCompletedLabResultsArray);
const mockUseConfig = vi.mocked(useConfig<ConfigObject>);
const mockUseFeatureFlag = vi.mocked(useFeatureFlag);
const mockUseOrderBasket = vi.mocked(useOrderBasket);
const mockUpdateOrderResult = vi.mocked(updateOrderResult);
const mockFetchSavedLabResults = vi.mocked(fetchSavedLabResults);
const mockUpdateObservation = vi.mocked(updateObservation);
const mockShowSnackbar = vi.mocked(showSnackbar);
const mockOpenmrsDatePicker = vi.mocked(OpenmrsDatePicker);

function formatDateInput(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

vi.mock('./lab-results.resource', async () => ({
  ...((await vi.importActual('./lab-results.resource')) as object),
  useOrderConceptByUuid: vi.fn(),
  useOrderConceptsByUuids: vi.fn(),
  useLabEncounter: vi.fn(),
  useObservation: vi.fn(),
  updateOrderResult: vi.fn().mockResolvedValue({}),
  completeOrderWithSavedResults: vi.fn().mockResolvedValue({}),
  fetchSavedLabResults: vi.fn().mockResolvedValue([]),
  updateObservation: vi.fn().mockResolvedValue({}),
  useCompletedLabResultsArray: vi.fn(),
}));

vi.mock('@openmrs/esm-patient-common-lib', async () => ({
  ...((await vi.importActual('@openmrs/esm-patient-common-lib')) as object),
  useOrderBasket: vi.fn(),
}));

const mockOrder = {
  uuid: 'order-uuid',
  concept: { uuid: 'concept-uuid' },
  encounter: { uuid: 'encounter-uuid' },
  patient: { uuid: 'patient-uuid' },
  orderNumber: 'ORD-1',
  careSetting: { uuid: 'care-setting-uuid' },
  orderer: { uuid: 'orderer-uuid' },
};

const mockCloseWorkspace = vi.fn();

// As launched by the patient chart: the patient is a window prop, and the chart's lab order form is supplied
const testProps: Workspace2DefinitionProps<
  LabResultsFormProps,
  Partial<PatientWorkspaceWindowProps>,
  SharedWorkspaceGroupProps
> = {
  closeWorkspace: mockCloseWorkspace,
  workspaceProps: {
    order: mockOrder as Order,
    labOrderWorkspaceName: 'add-lab-order',
  },
  windowProps: {
    patientUuid: mockPatient.id,
    patient: mockPatient,
    visitContext: null,
  },
  groupProps: {},
  launchChildWorkspace: vi.fn(),
  workspaceName: '',
  windowName: '',
  isRootWorkspace: false,
  showActionMenu: true,
};

// As launched by apps that still pass the patient as a (deprecated) workspace prop, e.g. the Laboratory app
const exportedTestProps = {
  closeWorkspace: mockCloseWorkspace,
  workspaceProps: {
    patient: mockPatient,
    order: mockOrder as Order,
  } satisfies LabResultsFormProps,
  windowProps: null as Partial<PatientWorkspaceWindowProps> | null,
  groupProps: {},
  launchChildWorkspace: vi.fn(),
  workspaceName: '',
  windowName: '',
  isRootWorkspace: false,
  showActionMenu: true,
};

describe('LabResultsForm', () => {
  beforeEach(() => {
    mockOpenmrsDatePicker.mockImplementation(({ id, labelText, value, onChange, invalid, invalidText }) => (
      <div>
        <label htmlFor={id}>{labelText}</label>
        <input
          id={id}
          type="date"
          value={value instanceof Date ? formatDateInput(value) : ''}
          onChange={(event) => onChange?.(event.target.value ? new Date(`${event.target.value}T00:00:00`) : null)}
        />
        {invalid && <span>{invalidText}</span>}
      </div>
    ));
    mockUseFeatureFlag.mockReturnValue(false);
    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(configSchema),
      enableAddTestsDuringResultEntry: false,
    });
    mockUseOrderBasket.mockReturnValue({
      orders: [],
      setOrders: vi.fn(),
      clearOrders: vi.fn(),
    });
    mockUseOrderConceptByUuids.mockReturnValue({
      concepts: [
        {
          uuid: 'concept-uuid',
          display: 'Test Concept',
          setMembers: [],
          datatype: { display: 'Numeric', hl7Abbreviation: 'NM' },
          hiAbsolute: 100,
          hiCritical: 80,
          hiNormal: 70,
          lowAbsolute: 0,
          lowCritical: 40,
          lowNormal: 50,
          units: 'mg/dL',
          allowDecimal: false,
        },
      ] as LabOrderConcept[],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });
    mockUseLabEncounter.mockReturnValue({
      encounter: { obs: [] } as Encounter,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });
    mockUseObservation.mockReturnValue({
      data: null,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });
    mockUseCompletedLabResultsArray.mockReturnValue({
      completeLabResults: [],
      isLoading: false,
      error: null,
      mutate: vi.fn(),
    });
    mockUsePatient.mockReturnValue({
      patient: mockPatient,
      patientUuid: mockPatient.id,
      isLoading: false,
      error: null,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('renders the patient header slot at the top of the workspace', () => {
    render(<LabResultsForm {...exportedTestProps} />);

    expect(mockExtensionSlot).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'patient-header-slot',
        state: {
          patient: mockPatient,
          patientUuid: mockPatient.id,
          hideActionsOverflow: true,
        },
      }),
      expect.anything(),
    );
  });

  test('does not render retrospective date/time controls when RDE is disabled', () => {
    render(<LabResultsForm {...testProps} />);

    expect(screen.queryByLabelText(/^date$/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^time$/i)).not.toBeInTheDocument();
  });

  test('renders the patient header slot before the results form', () => {
    const renderSlot = ({ name }) => {
      if (name === 'patient-header-slot') {
        return <div data-testid="patient-header-slot" />;
      }
      return null;
    };
    mockExtensionSlot.mockImplementationOnce(renderSlot).mockImplementationOnce(renderSlot);

    const { container } = render(<LabResultsForm {...exportedTestProps} />);
    const headerSlot = screen.getByTestId('patient-header-slot');
    // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
    const formElement = container.querySelector('form');

    expect(formElement).toBeInTheDocument();
    expect(headerSlot.compareDocumentPosition(formElement!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('only renders the patient header slot on tablet inside the patient chart', () => {
    mockUseLayoutType.mockReturnValue('small-desktop');
    render(<LabResultsForm {...testProps} groupProps={{ showPatientBanner: 'tabletOnly' }} />);
    expect(mockExtensionSlot.mock.calls.some(([props]) => props.name === 'patient-header-slot')).toBe(false);

    mockUseLayoutType.mockReturnValue('tablet');
    render(<LabResultsForm {...testProps} groupProps={{ showPatientBanner: 'tabletOnly' }} />);
    expect(mockExtensionSlot.mock.calls.some(([props]) => props.name === 'patient-header-slot')).toBe(true);
  });

  test('does not render the patient header slot while patient is loading', () => {
    mockUsePatient.mockReturnValue({
      patient: null,
      patientUuid: null,
      isLoading: true,
      error: null,
    });

    render(
      <LabResultsForm
        {...exportedTestProps}
        workspaceProps={{
          ...exportedTestProps.workspaceProps,
          patient: { uuid: 'rest-patient-uuid' } as unknown as fhir.Patient,
        }}
      />,
    );

    const headerSlotCall = mockExtensionSlot.mock.calls.find((call) => call[0].name === 'patient-header-slot');
    expect(headerSlotCall).toBeUndefined();
  });

  test('derives patientUuid from REST patient object and fetches FHIR patient', () => {
    const restPatient = { uuid: 'rest-patient-uuid' } as unknown as fhir.Patient;
    render(
      <LabResultsForm
        {...exportedTestProps}
        workspaceProps={{
          ...exportedTestProps.workspaceProps,
          patient: restPatient,
        }}
      />,
    );

    expect(mockUsePatient).toHaveBeenCalledWith('rest-patient-uuid');
  });

  test('uses patientUuid directly from workspaceProps if provided', () => {
    render(
      <LabResultsForm
        {...exportedTestProps}
        workspaceProps={{
          ...exportedTestProps.workspaceProps,
          patient: undefined,
          patientUuid: 'explicit-patient-uuid',
        }}
      />,
    );

    expect(mockUsePatient).toHaveBeenCalledWith('explicit-patient-uuid');
  });

  test('keeps the add tests section working while the patient loads', () => {
    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(configSchema),
      enableAddTestsDuringResultEntry: true,
    });
    mockUsePatient.mockReturnValue({ patient: null, patientUuid: null, isLoading: true, error: null });
    const restPatient = { uuid: 'rest-patient-uuid' } as unknown as fhir.Patient;

    render(
      <LabResultsForm
        {...exportedTestProps}
        workspaceProps={{
          ...exportedTestProps.workspaceProps,
          patient: restPatient,
          labOrderWorkspaceName: 'lab-app-test-results-add-lab-order-workspace',
        }}
      />,
    );

    expect(mockUseOrderBasket).toHaveBeenCalledWith(restPatient);
    expect(
      mockExtensionSlot.mock.calls.some(
        ([props]) => props.name === 'result-order-basket-slot' && props.state.patient === restPatient,
      ),
    ).toBe(true);
  });

  test('hides the add tests basket in patient chart context by default', () => {
    render(<LabResultsForm {...testProps} />);

    expect(screen.queryByText('Add Tests to this order')).not.toBeInTheDocument();
  });

  test('hides the add tests basket in exported context without a launch callback', () => {
    render(<LabResultsForm {...exportedTestProps} />);

    expect(screen.queryByText('Add Tests to this order')).not.toBeInTheDocument();
  });

  test('shows the add tests basket in patient chart context when enabled', () => {
    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(configSchema),
      enableAddTestsDuringResultEntry: true,
    });

    render(<LabResultsForm {...testProps} />);

    expect(screen.getByText('Add Tests to this order')).toBeInTheDocument();
  });

  test('hides the add tests basket in exported context with a child workspace name when disabled', () => {
    render(
      <LabResultsForm
        {...exportedTestProps}
        workspaceProps={{
          ...exportedTestProps.workspaceProps,
          labOrderWorkspaceName: 'lab-app-test-results-add-lab-order-workspace',
        }}
      />,
    );

    expect(screen.queryByText('Add Tests to this order')).not.toBeInTheDocument();
  });

  test('shows the add tests basket in exported context when enabled and a child workspace name is supplied', () => {
    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(configSchema),
      enableAddTestsDuringResultEntry: true,
    });

    render(
      <LabResultsForm
        {...exportedTestProps}
        workspaceProps={{
          ...exportedTestProps.workspaceProps,
          labOrderWorkspaceName: 'lab-app-test-results-add-lab-order-workspace',
        }}
      />,
    );

    expect(screen.getByText('Add Tests to this order')).toBeInTheDocument();
  });

  test('hides staged add-tests actions when disabled even if the basket has orders', () => {
    mockUseOrderBasket.mockReturnValue({
      orders: [
        {
          action: 'NEW',
          display: 'Extra Test',
          testType: { label: 'Extra Test', conceptUuid: 'extra-concept-uuid' },
          visit: null as any,
          isOrderIncomplete: false,
        },
      ] as Array<TestOrderBasketItem>,
      setOrders: vi.fn(),
      clearOrders: vi.fn(),
    });

    render(<LabResultsForm {...testProps} />);

    expect(screen.queryByRole('button', { name: /Cancel order/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save Tests/i })).not.toBeInTheDocument();
  });

  test('hides the add tests basket in edit mode even when enabled', () => {
    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(configSchema),
      enableAddTestsDuringResultEntry: true,
    });

    render(
      <LabResultsForm
        {...testProps}
        workspaceProps={{
          ...testProps.workspaceProps,
          order: { ...mockOrder, fulfillerStatus: 'COMPLETED' } as Order,
        }}
      />,
    );

    expect(screen.queryByText('Add Tests to this order')).not.toBeInTheDocument();
  });

  test('validates numeric input correctly', async () => {
    const user = userEvent.setup();
    render(<LabResultsForm {...testProps} />);

    const input = await screen.findByLabelText(`Test Concept (0 - 100 mg/dL)`);
    await user.type(input, '150');

    const saveButton = screen.getByRole('button', { name: /Save and close/i });
    await user.click(saveButton);

    await waitFor(() => {
      expect(screen.getByText('Test Concept must be between 0 and 100')).toBeInTheDocument();
    });
  });

  test('validate when we have a concept with allowDecimal set to true', async () => {
    const user = userEvent.setup();
    // if allowDecimal is true, we should allow decimal values
    mockUseOrderConceptByUuids.mockReturnValue({
      concepts: [
        {
          uuid: 'concept-uuid',
          display: 'Test Concept',
          setMembers: [],
          datatype: { display: 'Numeric', hl7Abbreviation: 'NM' },
          hiAbsolute: 100,
          lowAbsolute: null,
          lowCritical: null,
          lowNormal: null,
          hiCritical: null,
          hiNormal: null,
          units: 'mg/dL',
          allowDecimal: true,
        },
      ] as LabOrderConcept[],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });
    render(<LabResultsForm {...testProps} />);

    const input = screen.getByRole('spinbutton', {
      name: /Test Concept/i,
    });
    await user.type(input, '50.5');

    const saveButton = screen.getByRole('button', { name: /Save and close/i });
    await user.click(saveButton);

    await waitFor(() => {
      expect(screen.queryByText('Test Concept must be a whole number')).not.toBeInTheDocument();
    });
  });

  test('validate when we have a concept with allowDecimal set to null', async () => {
    const user = userEvent.setup();
    render(<LabResultsForm {...testProps} />);

    const input = await screen.findByLabelText(`Test Concept (0 - 100 mg/dL)`);
    await user.type(input, '50.5');

    const saveButton = screen.getByRole('button', { name: /Save and close/i });
    await user.click(saveButton);

    // if allowDecimal is null or false, we should not allow decimal values
    await waitFor(() => {
      expect(screen.getByText('Test Concept must be a whole number')).toBeInTheDocument();
    });
  });

  test('validate numeric input with negative value', async () => {
    const user = userEvent.setup();
    render(<LabResultsForm {...testProps} />);

    const input = await screen.findByLabelText(`Test Concept (0 - 100 mg/dL)`);
    await user.type(input, '-50');

    const saveButton = screen.getByRole('button', { name: /Save and close/i });
    await user.click(saveButton);

    await waitFor(() => {
      expect(screen.getByText('Test Concept must be between 0 and 100')).toBeInTheDocument();
    });
  });

  test('validate numeric input with zero value', async () => {
    const user = userEvent.setup();
    render(<LabResultsForm {...testProps} />);

    const input = await screen.findByLabelText('Test Concept (0 - 100 mg/dL)');
    await user.type(input, '0');

    await waitFor(() => {
      expect(screen.queryByText('Test Concept must be between 0 and 100')).not.toBeInTheDocument();
    });
  });

  test('validate numeric input with concept having only hiAbsolute', async () => {
    const user = userEvent.setup();
    mockUseOrderConceptByUuids.mockReturnValue({
      concepts: [
        {
          uuid: 'concept-uuid',
          display: 'Test Concept',
          setMembers: [],
          datatype: { display: 'Numeric', hl7Abbreviation: 'NM' },
          hiAbsolute: 100,
          lowAbsolute: null,
          lowCritical: null,
          lowNormal: null,
          hiCritical: null,
          hiNormal: null,
          units: 'mg/dL',
        },
      ] as LabOrderConcept[],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });
    render(<LabResultsForm {...testProps} />);

    const input = screen.getByRole('spinbutton', {
      name: /Test Concept/i,
    });
    await user.type(input, '150');

    const saveButton = screen.getByRole('button', { name: /Save and close/i });
    await user.click(saveButton);

    await waitFor(() => {
      expect(screen.getByText('Test Concept must be less than or equal to 100')).toBeInTheDocument();
    });
  });

  test('validate numeric input with concept having only lowAbsolute', async () => {
    const user = userEvent.setup();
    mockUseOrderConceptByUuids.mockReturnValue({
      concepts: [
        {
          uuid: 'concept-uuid',
          display: 'Test Concept',
          setMembers: [],
          datatype: { display: 'Numeric', hl7Abbreviation: 'NM' },
          lowAbsolute: 0,
          lowCritical: null,
          lowNormal: null,
          hiCritical: null,
          hiNormal: null,
          hiAbsolute: null,
          units: 'mg/dL',
        },
      ] as LabOrderConcept[],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });
    render(<LabResultsForm {...testProps} />);

    const input = screen.getByRole('spinbutton', {
      name: /Test Concept/i,
    });
    await user.type(input, '-50');

    const saveButton = screen.getByRole('button', { name: /Save and close/i });
    await user.click(saveButton);

    await waitFor(() => {
      expect(screen.getByText('Test Concept must be greater than or equal to 0')).toBeInTheDocument();
    });
  });

  test('validate numeric input for multiple fields', async () => {
    const user = userEvent.setup();
    mockUseOrderConceptByUuids.mockReturnValue({
      concepts: [
        {
          uuid: 'concept-uuid',
          display: 'Test Concept',
          setMembers: [],
          datatype: { display: 'Numeric', hl7Abbreviation: 'NM' },
          hiAbsolute: 60,
          lowAbsolute: 0,
          lowCritical: null,
          lowNormal: null,
          hiCritical: null,
          hiNormal: null,
          units: 'mg/dL',
          allowDecimal: true,
        },
        {
          uuid: 'concept-uuid2',
          display: 'Test Concept Percentage',
          setMembers: [],
          datatype: { display: 'Numeric', hl7Abbreviation: 'NM' },
          hiAbsolute: 100,
          lowAbsolute: 0,
          lowCritical: null,
          lowNormal: null,
          hiCritical: null,
          hiNormal: null,
          units: '%',
          allowDecimal: true,
        },
      ] as LabOrderConcept[],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });
    render(<LabResultsForm {...testProps} />);

    const input = await screen.findByLabelText(`Test Concept (0 - 60 mg/dL)`);
    await user.type(input, '80');

    const input2 = await screen.findByLabelText(`Test Concept Percentage (0 - 100 %)`);
    await user.type(input2, '120');

    const saveButton = screen.getByRole('button', { name: /Save and close/i });
    await user.click(saveButton);

    await waitFor(() => {
      expect(screen.getByText('Test Concept must be between 0 and 60')).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByText('Test Concept Percentage must be between 0 and 100')).toBeInTheDocument();
    });
  });

  test('submits form with valid data', async () => {
    const user = userEvent.setup();

    render(<LabResultsForm {...testProps} />);

    const input = await screen.findByLabelText(`Test Concept (0 - 100 mg/dL)`);
    await user.type(input, '50');

    const saveButton = screen.getByRole('button', { name: /Save and close/i });
    await user.click(saveButton);

    await waitFor(() => {
      expect(mockCloseWorkspace).toHaveBeenCalled();
    });
  });

  test('submits form with valid data for multiple Results', async () => {
    const user = userEvent.setup();
    mockUseOrderConceptByUuids.mockReturnValue({
      concepts: [
        {
          uuid: 'concept-uuid',
          display: 'Test Concept',
          setMembers: [],
          datatype: { display: 'Numeric', hl7Abbreviation: 'NM' },
          hiAbsolute: 60,
          lowAbsolute: 0,
          lowCritical: null,
          lowNormal: null,
          hiCritical: null,
          hiNormal: null,
          units: 'mg/dL',
          allowDecimal: true,
        },
        {
          uuid: 'concept-uuid2',
          display: 'Test Concept Percentage',
          setMembers: [],
          datatype: { display: 'Numeric', hl7Abbreviation: 'NM' },
          hiAbsolute: 100,
          lowAbsolute: 0,
          lowCritical: null,
          lowNormal: null,
          hiCritical: null,
          hiNormal: null,
          units: '%',
          allowDecimal: true,
        },
      ] as LabOrderConcept[],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });
    const mockCloseWorkspace = vi.fn();
    const mockCloseWorkspaceWithSavedChanges = vi.fn();

    render(<LabResultsForm {...testProps} closeWorkspace={mockCloseWorkspace} />);

    const input = await screen.findByLabelText(`Test Concept (0 - 60 mg/dL)`);
    await user.type(input, '50');

    const input2 = await screen.findByLabelText(`Test Concept Percentage (0 - 100 %)`);
    await user.type(input2, '90');

    const saveButton = screen.getByRole('button', { name: /Save and close/i });
    await user.click(saveButton);

    await waitFor(() => {
      expect(mockCloseWorkspace).toHaveBeenCalled();
    });
  });

  test('validate numeric input where concept is a set', async () => {
    const user = userEvent.setup();
    mockUseOrderConceptByUuids.mockReturnValue({
      concepts: [
        {
          uuid: 'concept-uuid',
          display: 'Test Concept',
          datatype: { display: 'Numeric', hl7Abbreviation: 'NM' },
          lowAbsolute: 0,
          lowCritical: null,
          lowNormal: null,
          hiCritical: null,
          hiNormal: null,
          hiAbsolute: null,
          units: 'mg/dL',
          setMembers: [
            {
              uuid: 'set-member-uuid',
              display: 'Set Member',
              setMembers: [],
              datatype: { display: 'Numeric', hl7Abbreviation: 'NM' },
              lowAbsolute: 50,
              lowCritical: 70,
              lowNormal: 80,
              hiCritical: 140,
              hiNormal: 120,
              hiAbsolute: 150,
              units: 'mg/dL',
            },
            {
              uuid: 'set-member-uuid-2',
              display: 'Set Member 2',
              setMembers: [],
              datatype: { display: 'Numeric', hl7Abbreviation: 'NM' },
              lowAbsolute: 5,
              lowCritical: 10,
              lowNormal: 15,
              hiCritical: 20,
              hiNormal: 25,
              hiAbsolute: 30,
              units: 'mg/dL',
            },
          ],
        },
      ] as LabOrderConcept[],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });
    render(<LabResultsForm {...testProps} />);

    // Normal input range
    const setMember1Input = screen.getByLabelText('Set Member (50 - 150 mg/dL)');
    await user.type(setMember1Input, '50');
    expect(screen.queryByText('Set Member must be between 50 and 150')).not.toBeInTheDocument();

    const setMember2Input = screen.getByLabelText('Set Member 2 (5 - 30 mg/dL)');
    await user.type(setMember2Input, '10');
    expect(screen.queryByText('Set Member must be between 5 and 30')).not.toBeInTheDocument();

    // Out of range input, upper limit
    await user.type(setMember1Input, '151');
    expect(await screen.findByText('Set Member must be between 50 and 150')).toBeInTheDocument();

    await user.type(setMember2Input, '31');
    expect(await screen.findByText('Set Member 2 must be between 5 and 30')).toBeInTheDocument();

    // Out of range input, lower limit
    await user.type(setMember1Input, '49');
    expect(await screen.findByText('Set Member must be between 50 and 150')).toBeInTheDocument();

    await user.type(setMember2Input, '4');
    expect(await screen.findByText('Set Member 2 must be between 5 and 30')).toBeInTheDocument();
  });

  test('lab results form submits the correct lab result payload when the concept is not a set', async () => {
    const user = userEvent.setup();
    mockUseOrderConceptByUuids.mockReturnValue({
      concepts: [
        {
          uuid: 'concept-uuid',
          display: 'Test Concept',
          setMembers: [],
          datatype: { display: 'Text', hl7Abbreviation: 'ST' } as Datatype,
          hiAbsolute: 100,
          lowAbsolute: 0,
          lowCritical: null,
          lowNormal: null,
          hiCritical: null,
          hiNormal: null,
          units: 'mg/dL',
        },
      ] as LabOrderConcept[],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    render(<LabResultsForm {...testProps} />);
    const input = await screen.findByRole('textbox', { name: /Test Concept/i });
    await user.type(input, '100');
    const submitButton = screen.getByRole('button', { name: 'Save and close' });
    await user.click(submitButton);

    expect(updateOrderResult).toHaveBeenCalledWith(
      'order-uuid',
      'encounter-uuid',
      { obs: [{ concept: { uuid: 'concept-uuid' }, order: { uuid: 'order-uuid' }, status: 'FINAL', value: '100' }] },
      { fulfillerComment: 'Test Results Entered', fulfillerStatus: 'COMPLETED' },
      {
        action: 'DISCONTINUE',
        careSetting: 'care-setting-uuid',
        concept: 'concept-uuid',
        encounter: 'encounter-uuid',
        orderer: mockOrder.orderer,
        patient: 'patient-uuid',
        previousOrder: 'order-uuid',
        type: 'testorder',
      },
      expect.anything(),
    );
  });

  test('includes the selected result timestamp when RDE is enabled for a single result', async () => {
    const user = userEvent.setup();
    mockUseFeatureFlag.mockReturnValue(true);

    render(<LabResultsForm {...testProps} />);
    await user.type(await screen.findByLabelText(`Test Concept (0 - 100 mg/dL)`), '100');
    await user.click(screen.getByRole('button', { name: 'Save and close' }));

    await waitFor(() => expect(mockUpdateOrderResult).toHaveBeenCalled());
    const observation = mockUpdateOrderResult.mock.calls[0][2].obs[0];
    expect(observation.obsDatetime).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00[+-]\d{2}:\d{2}$/);
  });

  test('shows a future timestamp error and prevents saving', async () => {
    const user = userEvent.setup();
    mockUseFeatureFlag.mockReturnValue(true);
    mockUpdateOrderResult.mockClear();
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);

    render(<LabResultsForm {...testProps} />);
    await user.type(await screen.findByLabelText('Test Concept (0 - 100 mg/dL)'), '50');
    fireEvent.change(screen.getByLabelText(/^date$/i), { target: { value: formatDateInput(tomorrow) } });

    expect(await screen.findByText('Result date and time cannot be in the future')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save and close' })).toBeDisabled();
    expect(mockUpdateOrderResult).not.toHaveBeenCalled();
  });

  test('clears a future timestamp error when AM/PM is corrected and allows saving', async () => {
    const user = userEvent.setup();
    mockUseFeatureFlag.mockReturnValue(true);
    mockUpdateOrderResult.mockClear();
    const now = new Date();
    now.setHours(16, 0, 0, 0);
    vi.spyOn(Date, 'now').mockReturnValue(now.getTime());

    render(<LabResultsForm {...testProps} />);
    await user.type(await screen.findByLabelText('Test Concept (0 - 100 mg/dL)'), '50');
    const timeInput = screen.getByLabelText(/^time$/i);
    await user.clear(timeInput);
    await user.type(timeInput, '11:45');
    await user.selectOptions(screen.getByLabelText(/time format/i), 'PM');

    expect(await screen.findByText('Result date and time cannot be in the future')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/time format/i), 'AM');

    await waitFor(() => {
      expect(screen.queryByText('Result date and time cannot be in the future')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Save and close' })).toBeEnabled();
    });
    await user.click(screen.getByRole('button', { name: 'Save and close' }));
    await waitFor(() => expect(mockUpdateOrderResult).toHaveBeenCalled());
  });

  test('clears a future timestamp error when the date is corrected and allows saving', async () => {
    const user = userEvent.setup();
    mockUseFeatureFlag.mockReturnValue(true);
    mockUpdateOrderResult.mockClear();
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);

    render(<LabResultsForm {...testProps} />);
    await user.type(await screen.findByLabelText('Test Concept (0 - 100 mg/dL)'), '50');
    const dateInput = screen.getByLabelText(/^date$/i);
    fireEvent.change(dateInput, { target: { value: formatDateInput(tomorrow) } });
    expect(await screen.findByText('Result date and time cannot be in the future')).toBeInTheDocument();

    fireEvent.change(dateInput, { target: { value: formatDateInput(yesterday) } });
    await waitFor(() => {
      expect(screen.queryByText('Result date and time cannot be in the future')).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Save and close' })).toBeEnabled();
    });
    await user.click(screen.getByRole('button', { name: 'Save and close' }));
    await waitFor(() => expect(mockUpdateOrderResult).toHaveBeenCalled());
  });

  test('lab results forms submits correct payload when the concept is a set and one set member is keyed', async () => {
    const user = userEvent.setup();
    mockUseOrderConceptByUuids.mockReturnValue({
      concepts: [
        {
          uuid: 'concept-uuid',
          display: 'Test Concept',
          set: true,
          setMembers: [
            {
              uuid: 'set-member-uuid-1',
              display: 'Set Member 1',
              concept: { uuid: 'concept-uuid-1', display: 'Concept 1' },
              datatype: { display: 'Numeric', hl7Abbreviation: 'NM' } as Datatype,
              hiAbsolute: 100,
              lowAbsolute: 0,
              lowCritical: null,
              lowNormal: null,
              hiCritical: null,
              hiNormal: null,
              units: 'mg/dL',
            },
            {
              uuid: 'set-member-uuid-2',
              display: 'Set Member 2',
              concept: { uuid: 'concept-uuid-2', display: 'Concept 2' },
              datatype: { display: 'Numeric', hl7Abbreviation: 'NM' } as Datatype,
              hiAbsolute: 80,
              lowAbsolute: 0,
              lowCritical: null,
              lowNormal: null,
              hiCritical: null,
              hiNormal: null,
              units: 'mmol/L',
            },
          ],
          datatype: { display: 'Numeric', hl7Abbreviation: 'NM' },
          hiAbsolute: 100,
          lowAbsolute: 0,
          lowCritical: null,
          lowNormal: null,
          hiCritical: null,
          hiNormal: null,
          units: 'mg/dL',
        },
      ] as unknown as LabOrderConcept[],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    render(<LabResultsForm {...testProps} />);
    const concept1Input = await screen.findByLabelText('Set Member 1 (0 - 100 mg/dL)');
    await user.type(concept1Input, '100');

    const submitButton = screen.getByRole('button', { name: 'Save and close' });
    await user.click(submitButton);

    // Expect the observation payload to include only the set member that was keyed
    expect(updateOrderResult).toHaveBeenCalledWith(
      'order-uuid',
      'encounter-uuid',
      {
        obs: [
          {
            concept: {
              uuid: 'concept-uuid',
            },
            status: 'FINAL',
            order: {
              uuid: 'order-uuid',
            },
            groupMembers: [
              {
                concept: {
                  uuid: 'set-member-uuid-1',
                },
                value: 100,
                status: 'FINAL',
                order: {
                  uuid: 'order-uuid',
                },
              },
            ],
          },
        ],
      },
      {
        fulfillerStatus: 'COMPLETED',
        fulfillerComment: 'Test Results Entered',
      },
      {
        previousOrder: 'order-uuid',
        type: 'testorder',
        action: 'DISCONTINUE',
        careSetting: 'care-setting-uuid',
        encounter: 'encounter-uuid',
        patient: 'patient-uuid',
        concept: 'concept-uuid',
        orderer: { uuid: 'orderer-uuid' },
      },
      expect.anything(),
    );
  });

  test('lab results form submits correct payload when the concept is a set and both set members are keyed', async () => {
    const user = userEvent.setup();
    mockUseOrderConceptByUuids.mockReturnValue({
      concepts: [
        {
          uuid: 'concept-uuid',
          display: 'Test Concept',
          set: true,
          setMembers: [
            {
              uuid: 'set-member-uuid-1',
              display: 'Set Member 1',
              concept: { uuid: 'concept-uuid-1', display: 'Concept 1' },
              datatype: { display: 'Numeric', hl7Abbreviation: 'NM' },
              hiAbsolute: 100,
              lowAbsolute: 0,
              lowCritical: null,
              lowNormal: null,
              hiCritical: null,
              hiNormal: null,
              units: 'mg/dL',
            },
            {
              uuid: 'set-member-uuid-2',
              display: 'Set Member 2',
              concept: { uuid: 'concept-uuid-2', display: 'Concept 2' },
              datatype: { display: 'Numeric', hl7Abbreviation: 'NM' },
              hiAbsolute: 80,
              lowAbsolute: 0,
              lowCritical: null,
              lowNormal: null,
              hiCritical: null,
              hiNormal: null,
              units: 'mmol/L',
            },
          ],
          datatype: { display: 'Numeric' },
          hiAbsolute: 100,
          lowAbsolute: 0,
          lowCritical: null,
          lowNormal: null,
          hiCritical: null,
          hiNormal: null,
          units: 'mg/dL',
        },
      ] as unknown as LabOrderConcept[],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    render(<LabResultsForm {...testProps} />);
    const concept1Input = await screen.findByLabelText('Set Member 1 (0 - 100 mg/dL)');
    await user.type(concept1Input, '100');

    const concept2Input = await screen.findByLabelText('Set Member 2 (0 - 80 mmol/L)');
    await user.type(concept2Input, '60');

    const submitButton = screen.getByRole('button', { name: 'Save and close' });
    await user.click(submitButton);

    // Expect the observation payload to include both set members with their respective values
    expect(updateOrderResult).toHaveBeenCalledWith(
      'order-uuid',
      'encounter-uuid',
      {
        obs: [
          {
            concept: {
              uuid: 'concept-uuid',
            },
            status: 'FINAL',
            order: {
              uuid: 'order-uuid',
            },
            groupMembers: [
              {
                concept: {
                  uuid: 'set-member-uuid-1',
                },
                value: 100,
                status: 'FINAL',
                order: {
                  uuid: 'order-uuid',
                },
              },
              {
                concept: {
                  uuid: 'set-member-uuid-2',
                },
                value: 60,
                status: 'FINAL',
                order: {
                  uuid: 'order-uuid',
                },
              },
            ],
          },
        ],
      },
      {
        fulfillerStatus: 'COMPLETED',
        fulfillerComment: 'Test Results Entered',
      },
      {
        previousOrder: 'order-uuid',
        type: 'testorder',
        action: 'DISCONTINUE',
        careSetting: 'care-setting-uuid',
        encounter: 'encounter-uuid',
        patient: 'patient-uuid',
        concept: 'concept-uuid',
        orderer: { uuid: 'orderer-uuid' },
      },
      expect.anything(),
    );
  });

  test('includes timestamps on a populated panel parent and members while omitting empty members', async () => {
    const user = userEvent.setup();
    mockUseFeatureFlag.mockReturnValue(true);
    mockUseOrderConceptByUuids.mockReturnValue({
      concepts: [
        {
          uuid: 'concept-uuid',
          display: 'Test Panel',
          set: true,
          setMembers: [
            {
              uuid: 'set-member-uuid-1',
              display: 'Set Member 1',
              datatype: { display: 'Numeric', hl7Abbreviation: 'NM' } as Datatype,
              hiAbsolute: 100,
              lowAbsolute: 0,
              allowDecimal: true,
            },
            {
              uuid: 'set-member-uuid-2',
              display: 'Set Member 2',
              datatype: { display: 'Numeric', hl7Abbreviation: 'NM' } as Datatype,
              hiAbsolute: 100,
              lowAbsolute: 0,
              allowDecimal: true,
            },
          ],
          datatype: { display: 'N/A', hl7Abbreviation: 'ZZ' } as Datatype,
        },
      ] as LabOrderConcept[],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    render(<LabResultsForm {...testProps} />);
    await user.type(await screen.findByLabelText(/Set Member 1/), '12');
    await user.click(screen.getByRole('button', { name: 'Save and close' }));

    await waitFor(() => expect(mockUpdateOrderResult).toHaveBeenCalled());
    const observations = mockUpdateOrderResult.mock.calls[0][2].obs;
    expect(observations).toHaveLength(1);
    expect(observations[0].obsDatetime).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(observations[0].groupMembers).toHaveLength(1);
    expect(observations[0].groupMembers[0].obsDatetime).toBe(observations[0].obsDatetime);
    expect(observations[0].groupMembers[0].value).toBe(12);
  });

  test('display error notification when the concept datatype is N/A', async () => {
    mockUseOrderConceptByUuids.mockReturnValue({
      concepts: [
        {
          uuid: 'concept-uuid',
          display: 'Test Concept',
          setMembers: [],
          datatype: { display: 'N/A' },
        },
      ] as LabOrderConcept[],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });
    render(<LabResultsForm {...testProps} />);

    const label = screen.getByText('Test Concept');
    expect(label).toBeInTheDocument();

    const errorNotification = screen.getByText(
      'This test needs to be configured with a specific type (like number, text, or choice list) to record results properly. Please contact your system administrator to fix this.',
    );
    expect(errorNotification).toBeInTheDocument();
  });

  test('should display second level of set members for a given concept, if present', () => {
    mockUseOrderConceptByUuids.mockReturnValue({
      concepts: [
        {
          uuid: 'concept-uuid',
          display: 'Test Concept',
          set: true,
          setMembers: [
            {
              uuid: 'set-member-uuid-1',
              display: 'Set Member 1',
              concept: { uuid: 'concept-uuid-1', display: 'Concept 1' },
              datatype: { display: 'Numeric', hl7Abbreviation: 'NM' },
              hiAbsolute: 100,
              lowAbsolute: 0,
              lowCritical: null,
              lowNormal: null,
              hiCritical: null,
              hiNormal: null,
              units: 'mg/dL',
            },
            {
              uuid: 'set-member-uuid-2',
              display: 'Set Member 2',
              concept: { uuid: 'concept-uuid-2', display: 'Concept 2' },
              datatype: { display: 'Numeric', hl7Abbreviation: 'NM' },
              hiAbsolute: 80,
              lowAbsolute: 0,
              lowCritical: null,
              lowNormal: null,
              hiCritical: null,
              hiNormal: null,
              units: 'mmol/L',
            },
            {
              uuid: 'set-member-uuid-3',
              display: 'Set Member 3',
              concept: { uuid: 'concept-uuid-3', display: 'Concept 3' },
              datatype: { display: 'N/A', hl7Abbreviation: 'ZZ' },
              set: true,
              setMembers: [
                {
                  uuid: 'set-member-uuid-3.1',
                  display: 'Set Member 3.1',
                  concept: { uuid: 'concept-uuid-3.1', display: 'Concept 3.1' },
                  datatype: { display: 'Numeric', hl7Abbreviation: 'NM' },
                  hiAbsolute: 80,
                  lowAbsolute: 0,
                  lowCritical: null,
                  lowNormal: null,
                  units: 'mg/dL',
                },
                {
                  uuid: 'set-member-uuid-3.2',
                  display: 'Set Member 3.2',
                  concept: { uuid: 'concept-uuid-3.2', display: 'Concept 3.2' },
                  datatype: { display: 'Numeric', hl7Abbreviation: 'NM' },
                  hiAbsolute: 80,
                  lowAbsolute: 0,
                  lowCritical: null,
                  units: 'mg/dL',
                },
              ],
            },
          ],
          datatype: { display: 'Numeric' },
          hiAbsolute: 100,
          lowAbsolute: 0,
          lowCritical: null,
          lowNormal: null,
          hiCritical: null,
          hiNormal: null,
          units: 'mg/dL',
        },
      ] as unknown as LabOrderConcept[],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    render(<LabResultsForm {...testProps} />);

    expect(screen.getByText('Set Member 3')).toBeInTheDocument();
    expect(screen.getByLabelText('Set Member 3.1 (0 - 80 mg/dL)')).toBeInTheDocument();
    expect(screen.getByLabelText('Set Member 3.2 (0 - 80 mg/dL)')).toBeInTheDocument();
  });

  test('should handle empty form submission', async () => {
    const user = userEvent.setup();
    render(<LabResultsForm {...testProps} />);

    const saveButton = screen.getByRole('button', { name: /Save and close/i });
    await user.click(saveButton);

    expect(screen.getByText('Please fill at least one field.')).toBeInTheDocument();
    expect(updateOrderResult).not.toHaveBeenCalled();
  });

  test('should disable save button when form has validation errors', async () => {
    const user = userEvent.setup();
    render(<LabResultsForm {...testProps} />);

    const input = await screen.findByLabelText(`Test Concept (0 - 100 mg/dL)`);
    await user.type(input, '150');

    const saveButton = screen.getByRole('button', { name: /Save and close/i });
    expect(saveButton).toBeDisabled();
  });

  test('refetches the saved results when saving the results fails', async () => {
    const user = userEvent.setup();
    const mockMutateResults = vi.fn();
    mockUseCompletedLabResultsArray.mockReturnValue({
      completeLabResults: [],
      isLoading: false,
      error: null,
      mutate: mockMutateResults,
    });
    mockUpdateOrderResult.mockRejectedValueOnce(new Error('Internal Server Error'));

    render(<LabResultsForm {...testProps} />);

    await user.type(await screen.findByLabelText(`Test Concept (0 - 100 mg/dL)`), '50');
    await user.click(screen.getByRole('button', { name: /Save and close/i }));

    await waitFor(() => expect(mockMutateResults).toHaveBeenCalled());
    expect(mockCloseWorkspace).not.toHaveBeenCalled();
  });

  test('updates results saved by an earlier attempt and completes the order instead of saving the results again', async () => {
    const user = userEvent.setup();
    const savedResult = { uuid: 'saved-obs-uuid', concept: { uuid: 'concept-uuid' }, value: '60' } as Observation;
    mockUseCompletedLabResultsArray.mockReturnValue({
      completeLabResults: [savedResult],
      isLoading: false,
      error: null,
      mutate: vi.fn(),
    });
    mockFetchSavedLabResults.mockResolvedValueOnce([savedResult]);

    render(<LabResultsForm {...testProps} />);

    const input = await screen.findByLabelText(`Test Concept (0 - 100 mg/dL)`);
    await waitFor(() => expect(input).toHaveValue(60));
    await user.clear(input);
    await user.type(input, '65');
    await user.click(screen.getByRole('button', { name: /Save and close/i }));

    await waitFor(() => expect(mockCloseWorkspace).toHaveBeenCalled());
    expect(updateObservation).toHaveBeenCalledWith('saved-obs-uuid', { value: 65 });
    expect(completeOrderWithSavedResults).toHaveBeenCalledWith(
      'order-uuid',
      { fulfillerComment: 'Test Results Entered', fulfillerStatus: 'COMPLETED' },
      expect.objectContaining({ action: 'DISCONTINUE', previousOrder: 'order-uuid' }),
      expect.anything(),
    );
    expect(updateOrderResult).not.toHaveBeenCalled();
  });

  test('preserves saved observation timestamps when an RDE edit leaves the selected time unchanged', async () => {
    const user = userEvent.setup();
    mockUseFeatureFlag.mockReturnValue(true);
    const savedDateTime = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const savedResult = {
      uuid: 'saved-obs-uuid',
      concept: { uuid: 'concept-uuid' },
      value: '60',
      obsDatetime: savedDateTime,
    } as Observation;
    mockUseCompletedLabResultsArray.mockReturnValue({
      completeLabResults: [savedResult],
      isLoading: false,
      error: null,
      mutate: vi.fn(),
    });

    render(
      <LabResultsForm
        {...testProps}
        workspaceProps={{ ...testProps.workspaceProps, order: { ...mockOrder, fulfillerStatus: 'COMPLETED' } as Order }}
      />,
    );
    const input = await screen.findByLabelText(`Test Concept (0 - 100 mg/dL)`);
    await waitFor(() => expect(input).toHaveValue(60));
    await user.clear(input);
    await user.type(input, '65');
    await user.click(screen.getByRole('button', { name: 'Save and close' }));

    await waitFor(() => expect(mockUpdateObservation).toHaveBeenCalled());
    expect(mockUpdateObservation).toHaveBeenCalledWith('saved-obs-uuid', { value: 65 });
  });

  test('updates the root and populated panel member timestamps when the selected time changes', async () => {
    const user = userEvent.setup();
    mockUseFeatureFlag.mockReturnValue(true);
    const savedDateTime = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const savedMemberDateTime = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    const savedResult = {
      uuid: 'saved-panel-uuid',
      concept: { uuid: 'concept-uuid' },
      obsDatetime: savedDateTime,
      groupMembers: [
        {
          uuid: 'saved-member-uuid',
          concept: { uuid: 'set-member-uuid-1' },
          value: '60',
          obsDatetime: savedMemberDateTime,
        },
      ],
    } as unknown as Observation;
    mockUseOrderConceptByUuids.mockReturnValue({
      concepts: [
        {
          uuid: 'concept-uuid',
          display: 'Test Panel',
          set: true,
          setMembers: [
            {
              uuid: 'set-member-uuid-1',
              display: 'Set Member 1',
              datatype: { display: 'Numeric', hl7Abbreviation: 'NM' } as Datatype,
              hiAbsolute: 100,
              lowAbsolute: 0,
              allowDecimal: true,
            },
          ],
          datatype: { display: 'N/A', hl7Abbreviation: 'ZZ' } as Datatype,
        },
      ] as LabOrderConcept[],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });
    mockUseCompletedLabResultsArray.mockReturnValue({
      completeLabResults: [savedResult],
      isLoading: false,
      error: null,
      mutate: vi.fn(),
    });

    render(
      <LabResultsForm
        {...testProps}
        workspaceProps={{ ...testProps.workspaceProps, order: { ...mockOrder, fulfillerStatus: 'COMPLETED' } as Order }}
      />,
    );
    await waitFor(() => expect(screen.getByLabelText(/Set Member 1/)).toHaveValue(60));
    const savedDate = new Date(savedDateTime);
    const expectedHours = savedDate.getHours() % 12 || 12;
    expect(screen.getByLabelText(/^time$/i)).toHaveValue(
      `${String(expectedHours).padStart(2, '0')}:${String(savedDate.getMinutes()).padStart(2, '0')}`,
    );
    expect(screen.getByLabelText(/time format/i)).toHaveValue(savedDate.getHours() >= 12 ? 'PM' : 'AM');
    const timeInput = screen.getByLabelText(/^time$/i);
    await user.clear(timeInput);
    await user.type(timeInput, '11:45');
    await user.click(screen.getByRole('button', { name: 'Save and close' }));

    await waitFor(() => expect(mockUpdateObservation).toHaveBeenCalled());
    const updateCalls = mockUpdateObservation.mock.calls;
    expect(updateCalls).toEqual(
      expect.arrayContaining([
        ['saved-member-uuid', expect.objectContaining({ value: 60, obsDatetime: expect.any(String) })],
        ['saved-panel-uuid', { obsDatetime: expect.any(String) }],
      ]),
    );
    expect(updateCalls[0][1].obsDatetime).not.toBe(savedMemberDateTime);
  });

  test('preserves distinct saved panel timestamps when an RDE edit leaves the selected time unchanged', async () => {
    const user = userEvent.setup();
    mockUseFeatureFlag.mockReturnValue(true);
    const savedDateTime = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString();
    const savedMemberDateTime = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    const savedResult = {
      uuid: 'saved-panel-uuid',
      concept: { uuid: 'concept-uuid' },
      obsDatetime: savedDateTime,
      groupMembers: [
        {
          uuid: 'saved-member-uuid',
          concept: { uuid: 'set-member-uuid-1' },
          value: '60',
          obsDatetime: savedMemberDateTime,
        },
      ],
    } as unknown as Observation;
    mockUseOrderConceptByUuids.mockReturnValue({
      concepts: [
        {
          uuid: 'concept-uuid',
          display: 'Test Panel',
          set: true,
          setMembers: [
            {
              uuid: 'set-member-uuid-1',
              display: 'Set Member 1',
              datatype: { display: 'Numeric', hl7Abbreviation: 'NM' } as Datatype,
              hiAbsolute: 100,
              lowAbsolute: 0,
              allowDecimal: true,
            },
          ],
          datatype: { display: 'N/A', hl7Abbreviation: 'ZZ' } as Datatype,
        },
      ] as LabOrderConcept[],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });
    mockUseCompletedLabResultsArray.mockReturnValue({
      completeLabResults: [savedResult],
      isLoading: false,
      error: null,
      mutate: vi.fn(),
    });

    render(
      <LabResultsForm
        {...testProps}
        workspaceProps={{ ...testProps.workspaceProps, order: { ...mockOrder, fulfillerStatus: 'COMPLETED' } as Order }}
      />,
    );
    const resultInput = await screen.findByLabelText(/Set Member 1/);
    await waitFor(() => expect(resultInput).toHaveValue(60));
    await user.clear(resultInput);
    await user.type(resultInput, '65');
    await user.click(screen.getByRole('button', { name: 'Save and close' }));

    await waitFor(() => expect(mockUpdateObservation).toHaveBeenCalled());
    expect(mockUpdateObservation).toHaveBeenCalledWith('saved-member-uuid', { value: 65 });
    expect(mockUpdateObservation).not.toHaveBeenCalledWith(
      'saved-member-uuid',
      expect.objectContaining({ obsDatetime: expect.any(String) }),
    );
    expect(mockUpdateObservation).not.toHaveBeenCalledWith(
      'saved-panel-uuid',
      expect.objectContaining({ obsDatetime: expect.any(String) }),
    );
  });

  test('completes results saved by an earlier attempt when the retry runs before the loaded results refresh', async () => {
    const user = userEvent.setup();
    mockFetchSavedLabResults.mockResolvedValueOnce([
      { uuid: 'saved-obs-uuid', concept: { uuid: 'concept-uuid' }, value: '60' } as Observation,
    ]);

    render(<LabResultsForm {...testProps} />);

    await user.type(await screen.findByLabelText(`Test Concept (0 - 100 mg/dL)`), '65');
    await user.click(screen.getByRole('button', { name: /Save and close/i }));

    await waitFor(() => expect(mockCloseWorkspace).toHaveBeenCalled());
    expect(updateObservation).toHaveBeenCalledWith('saved-obs-uuid', { value: 65 });
    expect(completeOrderWithSavedResults).toHaveBeenCalled();
    expect(updateOrderResult).not.toHaveBeenCalled();
  });

  test('does not save anything when checking for saved results fails', async () => {
    const user = userEvent.setup();
    mockFetchSavedLabResults.mockRejectedValueOnce(new Error('Network error'));

    render(<LabResultsForm {...testProps} />);

    await user.type(await screen.findByLabelText(`Test Concept (0 - 100 mg/dL)`), '50');
    await user.click(screen.getByRole('button', { name: /Save and close/i }));

    await waitFor(() => expect(mockFetchSavedLabResults).toHaveBeenCalled());
    expect(updateOrderResult).not.toHaveBeenCalled();
    expect(updateObservation).not.toHaveBeenCalled();
    expect(completeOrderWithSavedResults).not.toHaveBeenCalled();
    expect(mockCloseWorkspace).not.toHaveBeenCalled();
  });

  test('does not complete the order when updating results saved by an earlier attempt fails', async () => {
    const user = userEvent.setup();
    mockFetchSavedLabResults.mockResolvedValueOnce([
      { uuid: 'saved-obs-uuid', concept: { uuid: 'concept-uuid' }, value: '60' } as Observation,
    ]);
    mockUpdateObservation.mockRejectedValueOnce(new Error('Internal Server Error'));

    render(<LabResultsForm {...testProps} />);

    await user.type(await screen.findByLabelText(`Test Concept (0 - 100 mg/dL)`), '65');
    await user.click(screen.getByRole('button', { name: /Save and close/i }));

    await waitFor(() =>
      expect(mockShowSnackbar).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'error', subtitle: 'Could not save results for Test Concept' }),
      ),
    );
    expect(completeOrderWithSavedResults).not.toHaveBeenCalled();
    expect(mockCloseWorkspace).not.toHaveBeenCalled();
  });

  test('names the tests whose results could not be updated', async () => {
    const user = userEvent.setup();
    const numericConcept = (uuid: string, display: string) =>
      ({
        uuid,
        display,
        setMembers: [],
        datatype: { display: 'Numeric', hl7Abbreviation: 'NM' },
        hiAbsolute: 100,
        lowAbsolute: 0,
        units: 'mg/dL',
        allowDecimal: false,
      }) as LabOrderConcept;
    mockUseOrderConceptByUuids.mockReturnValue({
      concepts: [
        numericConcept('first-concept-uuid', 'First Concept'),
        numericConcept('second-concept-uuid', 'Second Concept'),
      ],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });
    mockUseCompletedLabResultsArray.mockReturnValue({
      completeLabResults: [
        { uuid: 'first-obs-uuid', concept: { uuid: 'first-concept-uuid' }, value: '60' } as Observation,
        { uuid: 'second-obs-uuid', concept: { uuid: 'second-concept-uuid' }, value: '70' } as Observation,
      ],
      isLoading: false,
      error: null,
      mutate: vi.fn(),
    });
    mockUpdateObservation.mockRejectedValueOnce(new Error('Internal Server Error'));
    render(
      <LabResultsForm
        {...testProps}
        workspaceProps={{ ...testProps.workspaceProps, order: { ...mockOrder, fulfillerStatus: 'COMPLETED' } as Order }}
      />,
    );

    const firstInput = await screen.findByLabelText('First Concept (0 - 100 mg/dL)');
    const secondInput = screen.getByLabelText('Second Concept (0 - 100 mg/dL)');
    await waitFor(() => expect(secondInput).toHaveValue(70));
    await user.clear(firstInput);
    await user.clear(secondInput);
    await user.type(secondInput, '75');
    await user.click(screen.getByRole('button', { name: /Save and close/i }));

    await waitFor(() =>
      expect(mockShowSnackbar).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'error', subtitle: 'Could not save results for Second Concept' }),
      ),
    );
    expect(mockUpdateObservation).toHaveBeenCalledTimes(1);
    expect(mockUpdateObservation).toHaveBeenCalledWith('second-obs-uuid', { value: 75 });
  });

  test('names a nested panel member whose result could not be updated', async () => {
    const user = userEvent.setup();
    mockUseOrderConceptByUuids.mockReturnValue({
      concepts: [
        {
          uuid: 'concept-uuid',
          display: 'Test Panel',
          set: true,
          datatype: { display: 'N/A', hl7Abbreviation: 'ZZ' },
          setMembers: [
            {
              uuid: 'nested-panel-uuid',
              display: 'Nested Panel',
              set: true,
              datatype: { display: 'N/A', hl7Abbreviation: 'ZZ' },
              setMembers: [
                {
                  uuid: 'nested-member-uuid',
                  display: 'Nested Member',
                  setMembers: [],
                  datatype: { display: 'Numeric', hl7Abbreviation: 'NM' },
                  hiAbsolute: 80,
                  lowAbsolute: 0,
                  units: 'mg/dL',
                },
              ],
            },
          ],
        },
      ] as unknown as LabOrderConcept[],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });
    render(
      <LabResultsForm
        {...testProps}
        workspaceProps={{ ...testProps.workspaceProps, order: { ...mockOrder, fulfillerStatus: 'COMPLETED' } as Order }}
      />,
    );

    await user.type(await screen.findByLabelText('Nested Member (0 - 80 mg/dL)'), '40');
    await user.click(screen.getByRole('button', { name: /Save and close/i }));

    await waitFor(() =>
      expect(mockShowSnackbar).toHaveBeenCalledWith(
        expect.objectContaining({ kind: 'error', subtitle: 'Could not save results for Nested Member' }),
      ),
    );
  });

  test("shows the backend's error message when saving the results fails", async () => {
    const user = userEvent.setup();
    mockUpdateOrderResult.mockRejectedValueOnce({
      message: 'Server responded with 500 (Internal Server Error) for url /openmrs/ws/rest/v1/order',
      responseBody: { error: { message: 'Cannot stop an order that is already stopped, expired or voided' } },
    });

    render(<LabResultsForm {...testProps} />);

    await user.type(await screen.findByLabelText(`Test Concept (0 - 100 mg/dL)`), '50');
    await user.click(screen.getByRole('button', { name: /Save and close/i }));

    await waitFor(() =>
      expect(mockShowSnackbar).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'error',
          subtitle: 'Cannot stop an order that is already stopped, expired or voided',
        }),
      ),
    );
  });

  test('saves what the user typed when saved results load after they edit a field', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<LabResultsForm {...testProps} />);

    const input = await screen.findByLabelText(`Test Concept (0 - 100 mg/dL)`);
    await user.type(input, '65');

    const savedResult = { uuid: 'saved-obs-uuid', concept: { uuid: 'concept-uuid' }, value: '60' } as Observation;
    mockUseCompletedLabResultsArray.mockReturnValue({
      completeLabResults: [savedResult],
      isLoading: false,
      error: null,
      mutate: vi.fn(),
    });
    rerender(<LabResultsForm {...testProps} />);

    await waitFor(() => expect(screen.getByLabelText(`Test Concept (0 - 100 mg/dL)`)).toHaveValue(65));

    mockFetchSavedLabResults.mockResolvedValueOnce([savedResult]);
    await user.click(screen.getByRole('button', { name: /Save and close/i }));

    await waitFor(() => expect(mockCloseWorkspace).toHaveBeenCalled());
    expect(updateObservation).toHaveBeenCalledWith('saved-obs-uuid', { value: 65 });
    expect(mockShowSnackbar).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'success',
        subtitle: 'Lab results for ORD-1 have been successfully updated',
      }),
    );
  });
});
