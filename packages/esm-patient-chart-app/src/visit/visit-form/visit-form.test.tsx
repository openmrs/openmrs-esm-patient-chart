import React from 'react';
import { vi, describe, it, expect, test, beforeEach, afterEach } from 'vitest';
import dayjs from 'dayjs';
import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  type FetchResponse,
  ExtensionSlot,
  getDefaultsFromConfigSchema,
  OpenmrsDatePicker,
  saveVisit,
  showSnackbar,
  updateVisit,
  useConfig,
  useEmrConfiguration,
  useLayoutType,
  useLocations,
  usePatient,
  useVisit,
  useVisitTypes,
  Workspace2,
  type Visit,
  type Workspace2DefinitionProps,
} from '@openmrs/esm-framework';
import { mockLocations, mockPastVisitWithEncounters, mockVisitTypes, mockVisitWithAttributes } from '__mocks__';
import { mockPatient } from 'tools';
import { type ChartConfig, esmPatientChartSchema } from '../../config-schema';
import { useVisitAttributeType } from '../hooks/useVisitAttributeType';
import {
  computeEarliestAllowedStartDate,
  convertToDateTimeFields,
  createVisitAttribute,
  deleteVisitAttribute,
  getLatestAllowedVisitDate,
  updateVisitAttribute,
  useAllowOverlappingVisits,
  useEarliestAllowedVisitStartDate,
  useVisitFormCallbacks,
  useVisitFormSchemaAndDefaultValues,
} from './visit-form.resource';
import VisitForm, { type VisitFormProps, type VisitFormWindowProps } from './visit-form.workspace';

const visitUuid = 'test_visit_uuid';
const visitAttributes = {
  punctuality: {
    uuid: '57ea0cbb-064f-4d09-8cf4-e8228700491c',
    name: 'Punctuality',
    display: 'Punctuality',
    datatypeClassname: 'org.openmrs.customdatatype.datatype.ConceptDatatype' as const,
    datatypeConfig: '',
    preferredHandlerClassname: 'default',
    description: '',
    retired: false,
  },
  insurancePolicyNumber: {
    uuid: 'aac48226-d143-4274-80e0-264db4e368ee',
    name: 'Insurance Policy Number',
    display: 'Insurance Policy Number',
    datatypeConfig: '',
    datatypeClassname: 'org.openmrs.customdatatype.datatype.FreeTextDatatype',
    description: '',
    preferredHandlerClassname: 'default',
    retired: false,
  },
  followUpDate: {
    uuid: 'f2e6c103-2d54-4645-b2bb-32f4f31d1710',
    name: 'Follow-up date',
    display: 'Follow-up date',
    datatypeConfig: '',
    datatypeClassname: 'org.openmrs.customdatatype.datatype.DateDatatype',
    description: '',
    preferredHandlerClassname: 'default',
    retired: false,
  },
};

const mockCloseWorkspace = vi.fn();
type VisitFormWorkspaceDefinitionProps = Workspace2DefinitionProps<VisitFormProps, VisitFormWindowProps, object>;

const defaultProps: VisitFormWorkspaceDefinitionProps = {
  closeWorkspace: mockCloseWorkspace,
  workspaceProps: {
    openedFrom: 'test',
  },
  windowProps: {
    patientUuid: mockPatient.id,
    patient: mockPatient,
    visitContext: null,
  },
  groupProps: { showPatientBanner: 'tabletOnly' },
  workspaceName: '',
  launchChildWorkspace: vi.fn(),
  windowName: '',
  isRootWorkspace: false,
  showActionMenu: true,
};

const defaultVisitLocation = {
  display: 'Outpatient Clinic',
  uuid: 'location-a',
};
const mockUseDefaultVisitLocation = vi.fn().mockReturnValue(defaultVisitLocation);

const mockSaveVisit = vi.mocked(saveVisit);
const mockUpdateVisit = vi.mocked(updateVisit);
const mockWorkspace2 = vi.mocked(Workspace2);
const mockUseConfig = vi.mocked(useConfig<ChartConfig>);
const mockUseVisitAttributeType = vi.mocked(useVisitAttributeType);
const mockUseVisit = vi.mocked(useVisit);
const mockUseVisitTypes = vi.mocked(useVisitTypes);
const mockUseLocations = vi.mocked(useLocations);
const mockUseEmrConfiguration = vi.mocked(useEmrConfiguration);
const mockOpenmrsDatePicker = vi.mocked(OpenmrsDatePicker);
const mockExtensionSlot = vi.mocked(ExtensionSlot);
const mockUseLayoutType = vi.mocked(useLayoutType);
const mockUsePatient = vi.mocked(usePatient);

// from ./visit-form.resource
const mockOnVisitCreatedOrUpdatedCallback = vi.fn();
vi.mocked(useVisitFormCallbacks).mockReturnValue([
  new Map([['test-extension-id', { onVisitCreatedOrUpdated: mockOnVisitCreatedOrUpdatedCallback }]]), // visitFormCallbacks
  vi.fn(), // setVisitFormCallbacks
]);
const mockCreateVisitAttribute = vi.mocked(createVisitAttribute).mockResolvedValue({} as unknown as FetchResponse);
const mockUpdateVisitAttribute = vi.mocked(updateVisitAttribute).mockResolvedValue({} as unknown as FetchResponse);
const mockDeleteVisitAttribute = vi.mocked(deleteVisitAttribute).mockResolvedValue({} as unknown as FetchResponse);

const { mockSetActiveVisit } = vi.hoisted(() => ({ mockSetActiveVisit: vi.fn() }));

vi.mock('@openmrs/esm-patient-common-lib', async () => ({
  ...((await vi.importActual('@openmrs/esm-patient-common-lib')) as object),
  usePatientChartStore: vi.fn(() => ({ setActiveVisit: mockSetActiveVisit })),
  useActivePatientEnrollment: vi.fn().mockReturnValue({
    activePatientEnrollment: [],
    isLoading: false,
  }),
}));

vi.mock('../hooks/useVisitAttributeType', () => ({
  useVisitAttributeType: vi.fn((attributeUuid) => {
    if (attributeUuid === visitAttributes.punctuality.uuid) {
      return {
        isLoading: false,
        error: null,
        data: visitAttributes.punctuality,
      };
    }
    if (attributeUuid === visitAttributes.insurancePolicyNumber.uuid) {
      return {
        isLoading: false,
        error: null,
        data: visitAttributes.insurancePolicyNumber,
      };
    }
    if (attributeUuid === visitAttributes.followUpDate.uuid) {
      return {
        isLoading: false,
        error: null,
        data: visitAttributes.followUpDate,
      };
    }
  }),
  useVisitAttributeTypes: vi.fn(() => ({
    isLoading: false,
    error: null,
    visitAttributeTypes: [visitAttributes.punctuality, visitAttributes.insurancePolicyNumber],
  })),
  useConceptAnswersForVisitAttributeType: vi.fn(() => ({
    isLoading: false,
    error: null,
    answers: [
      {
        uuid: '66cdc0a1-aa19-4676-af51-80f66d78d9eb',
        display: 'On time',
        links: [
          {
            rel: 'self',
            uri: 'http://localhost:8080/openmrs/ws/rest/v1/concept/66cdc0a1-aa19-4676-af51-80f66d78d9eb',
            resourceAlias: 'concept',
          },
        ],
      },
      {
        uuid: '66cdc0a1-aa19-4676-af51-80f66d78d9ec',
        display: 'Late',
        links: [
          {
            rel: 'self',
            uri: 'http://localhost:8080/openmrs/ws/rest/v1/concept/66cdc0a1-aa19-4676-af51-80f66d78d9ec',
            resourceAlias: 'concept',
          },
        ],
      },
    ],
  })),
}));

vi.mock('../hooks/useDefaultFacilityLocation', async () => {
  const requireActual = (await vi.importActual('../hooks/useDefaultFacilityLocation')) as object;

  return {
    ...requireActual,
    useDefaultFacilityLocation: vi.fn(() => ({
      defaultFacility: null,
      isLoading: false,
      error: null,
    })),
  };
});

vi.mock('../hooks/useDefaultVisitLocation', async () => {
  const requireActual = (await vi.importActual('../hooks/useDefaultVisitLocation')) as object;

  return {
    ...requireActual,
    useDefaultVisitLocation: vi.fn((...args) => mockUseDefaultVisitLocation(...args)),
  };
});

vi.mock('./visit-form.resource', async () => {
  const requireActual = (await vi.importActual('./visit-form.resource')) as object;
  return {
    ...requireActual,
    useAllowOverlappingVisits: vi.fn(),
    useVisitFormCallbacks: vi.fn(),
    useEarliestAllowedVisitStartDate: vi.fn(),
    createVisitAttribute: vi.fn(),
    updateVisitAttribute: vi.fn(),
    deleteVisitAttribute: vi.fn(),
  };
});

const mockUseEarliestAllowedVisitStartDate = vi.mocked(useEarliestAllowedVisitStartDate);
mockUseEarliestAllowedVisitStartDate.mockReturnValue({ earliestAllowedStartDate: null, isLoading: false });

const mockUseAllowOverlappingVisits = vi.mocked(useAllowOverlappingVisits);
mockUseAllowOverlappingVisits.mockReturnValue({ allowOverlappingVisits: true, isLoading: false });

mockSaveVisit.mockResolvedValue({
  status: 201,
  data: {
    uuid: visitUuid,
    visitType: {
      display: 'Facility Visit',
    },
  },
} as unknown as FetchResponse<Visit>);

describe('Visit form', () => {
  beforeEach(() => {
    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(esmPatientChartSchema),
      visitAttributeTypes: [
        {
          uuid: visitAttributes.punctuality.uuid,
          required: false,
          displayInThePatientBanner: true,
        },
        {
          uuid: visitAttributes.insurancePolicyNumber.uuid,
          required: false,
          displayInThePatientBanner: true,
        },
      ],
    });
    mockUseVisitTypes.mockReturnValue(mockVisitTypes);
    mockUseLocations.mockReturnValue(mockLocations);
    mockUseEmrConfiguration.mockReturnValue({
      emrConfiguration: {
        atFacilityVisitType: null,
      },
      isLoadingEmrConfiguration: false,
      errorFetchingEmrConfiguration: null,
      mutateEmrConfiguration: null,
    });
    mockUseDefaultVisitLocation.mockReset();
    mockUseDefaultVisitLocation.mockReturnValue(defaultVisitLocation);
  });

  it('renders the Start Visit form with all the relevant fields and values', async () => {
    const user = userEvent.setup();
    renderVisitForm();

    // ===================
    // Testing the visit status content switcher and how they show/hide the visit start/end fields
    const visitStatusNew = screen.getByRole('tab', { name: /new/i });
    const visitStatusOngoing = screen.getByRole('tab', { name: /ongoing/i });
    const visitStatusPast = screen.getByRole('tab', { name: /in the past/i });
    expect(visitStatusNew).toBeInTheDocument();
    expect(visitStatusOngoing).toBeInTheDocument();
    expect(visitStatusPast).toBeInTheDocument();

    const visitStartDate = () => screen.queryByLabelText(/start date/i);
    const visitStartTime = () => screen.queryByRole('textbox', { name: /start time/i });
    const visitStartTimeFormat = () => screen.queryByRole('combobox', { name: /start time format/i });
    const visitEndDate = () => screen.queryByLabelText(/end date/i);
    const visitEndTime = () => screen.queryByRole('textbox', { name: /end time/i });
    const visitEndTimeFormat = () => screen.queryByRole('combobox', { name: /end time format/i });

    // when visit status is new, no start date / end date fields
    await user.click(visitStatusNew);
    expect(visitStartDate()).not.toBeInTheDocument();
    expect(visitStartTime()).not.toBeInTheDocument();
    expect(visitStartTimeFormat()).not.toBeInTheDocument();
    expect(visitEndDate()).not.toBeInTheDocument();
    expect(visitEndTime()).not.toBeInTheDocument();
    expect(visitEndTimeFormat()).not.toBeInTheDocument();

    // when visit status is ongoing, should have only start date fields
    await visitStatusOngoing.click();
    expect(visitStartDate()).toBeInTheDocument();
    expect(visitStartTime()).toBeInTheDocument();
    expect(visitStartTimeFormat()).toBeInTheDocument();
    expect(visitEndDate()).not.toBeInTheDocument();
    expect(visitEndTime()).not.toBeInTheDocument();
    expect(visitEndTimeFormat()).not.toBeInTheDocument();

    // when visit status is past, should have both start date and end date fields
    await visitStatusPast.click();
    expect(visitStartDate()).toBeInTheDocument();
    expect(visitStartTime()).toBeInTheDocument();
    expect(visitStartTimeFormat()).toBeInTheDocument();
    expect(visitEndDate()).toBeInTheDocument();
    expect(visitEndTime()).toBeInTheDocument();
    expect(visitEndTimeFormat()).toBeInTheDocument();
    // ===================

    expect(screen.getByRole('combobox', { name: /Select a location/i })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /HIV Return Visit/ })).toBeInTheDocument();
    expect(screen.getByText(/Punctuality/i)).toBeInTheDocument();

    expect(screen.getByRole('button', { name: /Start Visit/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Discard/i })).toBeInTheDocument();

    // Testing the location picker
    const combobox = screen.getByRole('combobox', { name: /Select a location/i });
    expect(screen.getByText(/Outpatient Visit/i)).toBeInTheDocument();
    await user.click(combobox);
    expect(screen.getByText(/Mosoriot/i)).toBeInTheDocument();
    expect(screen.getByText(/Inpatient Ward/i)).toBeInTheDocument();
  });

  it('does not render visit type combo box if atFacilityVisitType set', async () => {
    mockUseEmrConfiguration.mockReturnValue({
      emrConfiguration: {
        atFacilityVisitType: {
          uuid: 'some-uuid1',
        },
      },
      isLoadingEmrConfiguration: false,
      errorFetchingEmrConfiguration: null,
      mutateEmrConfiguration: null,
    });
    renderVisitForm();
    expect(screen.queryByRole('radio', { name: /HIV Return Visit/ })).not.toBeInTheDocument();
  });

  it('renders a validation error when required fields are not filled', async () => {
    const user = userEvent.setup();

    renderVisitForm();

    const saveButton = screen.getByRole('button', { name: /start visit/i });
    const locationPicker = screen.getByRole('combobox', { name: /select a location/i });
    await user.click(locationPicker);
    await user.click(screen.getByText('Inpatient Ward'));
    await user.click(saveButton);

    expect(screen.getByText(/missing visit type/i)).toBeInTheDocument();
    expect(screen.getByText(/please select a visit type/i)).toBeInTheDocument();

    await user.click(screen.getByLabelText(/Outpatient visit/i));
  });

  it('keeps user selections when default values update', async () => {
    const user = userEvent.setup();
    mockUseDefaultVisitLocation.mockReturnValueOnce({}).mockReturnValue({
      display: 'Inpatient Ward',
      uuid: 'location-b',
    });

    const props: VisitFormWorkspaceDefinitionProps = {
      ...defaultProps,
      windowProps: {
        ...defaultProps.windowProps,
        visitContext: null,
      },
    };
    const { rerender } = render(<VisitForm {...props} />);

    const visitStatusOngoing = screen.getByRole('tab', { name: /ongoing/i });
    await user.click(visitStatusOngoing);
    const outpatientVisitRadio = screen.getByRole('radio', { name: /^Outpatient Visit$/i });
    await user.click(outpatientVisitRadio);

    expect(outpatientVisitRadio).toBeChecked();

    rerender(<VisitForm {...props} />);

    await waitFor(() => expect(screen.getByRole('radio', { name: /^Outpatient Visit$/i })).toBeChecked());
  });

  it('displays an error message when the visit start time is in the future', async () => {
    const user = userEvent.setup();

    renderVisitForm();

    await user.click(screen.getByRole('tab', { name: /ongoing/i }));
    const dateInput = screen.getByRole('textbox', { name: /start date/i });
    const timeInput = screen.getByRole('textbox', { name: /start time/i });
    const amPmSelect = screen.getByRole('combobox', { name: /start time format/i });
    const saveButton = screen.getByRole('button', { name: /Start visit/i });
    const futureTime = dayjs().add(1, 'hour');

    expect(dateInput).toBeEnabled();
    await user.clear(dateInput);
    await user.click(dateInput);
    fireEvent.change(dateInput, { target: { value: futureTime.format('YYYY-MM-DD') } });

    await user.clear(timeInput);
    await user.type(timeInput, futureTime.format('hh:mm'));
    await user.selectOptions(amPmSelect, futureTime.format('A'));
    await user.tab();

    // ***
    // For some reason, DatePicker and TimePicker does not get react hook form's zod validation
    // errors with onChange events when in unit tests. Validation triggers only when
    // the required fields (Visit type and location) are filled out and the save button is pressed.

    // Set Visit type
    await user.click(screen.getByLabelText(/Outpatient visit/i));
    // Set location
    const locationPicker = screen.getByRole('combobox', { name: /Select a location/i });
    await user.click(locationPicker);
    await user.click(screen.getByText('Inpatient Ward'));
    await user.click(saveButton);

    expect(timeInput).toHaveValue(futureTime.format('hh:mm'));
    expect(screen.getByText(/start time cannot be in the future/i)).toBeInTheDocument();
  });

  // FIXME: Make the date input work
  it.skip('allows to enter start date in the past when visit status is ongoing', async () => {
    const user = userEvent.setup();

    renderVisitForm();

    await user.click(screen.getByRole('tab', { name: /ongoing/i }));
    const dateInput = screen.queryByLabelText(/start date/i) as HTMLInputElement;
    const timeInput = screen.getByRole('textbox', { name: /start time/i }) as HTMLInputElement;
    const amPmSelect = screen.getByRole('combobox', { name: /start time format/i });
    const pastTime = dayjs().subtract(1, 'month');

    expect(dateInput).toBeEnabled();
    await user.clear(dateInput);
    await user.click(dateInput);
    await user.type(dateInput, pastTime.format('DD/MM/YYYY') + '{enter}');
    await user.tab();
    await user.type(timeInput, pastTime.format('hh:mm'));
    await user.selectOptions(amPmSelect, pastTime.format('A'));
    await user.tab();

    expect(dateInput).toHaveValue(pastTime.format('DD/MM/YYYY'));
  });

  it('create a new visit upon successful submission of the form', async () => {
    const user = userEvent.setup();

    renderVisitForm();

    const saveButton = screen.getByRole('button', { name: /Start visit/i });

    // Set visit type
    await user.click(screen.getByLabelText(/Outpatient visit/i));

    // Set location
    const locationPicker = screen.getByRole('combobox', { name: /Select a location/i });
    await user.click(locationPicker);
    await user.click(screen.getByText('Inpatient Ward'));

    await user.click(saveButton);
    expect(mockSaveVisit).toHaveBeenCalledTimes(1);
    expect(mockSaveVisit).toHaveBeenCalledWith(
      {
        location: mockLocations[1].uuid,
        patient: mockPatient.id,
        visitType: 'some-uuid1',
        startDatetime: null,
        stopDatetime: null,
      },
      expect.any(Object),
    );

    expect(showSnackbar).toHaveBeenCalledTimes(1);
    expect(showSnackbar).toHaveBeenCalledWith({
      isLowContrast: true,
      subtitle: expect.stringContaining('started successfully'),
      kind: 'success',
      title: 'Visit started',
    });
  });

  it('calls the onVisitStarted workspace prop with the saved visit after closing the form', async () => {
    const user = userEvent.setup();
    const onVisitStarted = vi.fn();

    render(<VisitForm {...defaultProps} workspaceProps={{ ...defaultProps.workspaceProps, onVisitStarted }} />);

    await user.click(screen.getByLabelText(/Outpatient visit/i));
    await user.click(screen.getByRole('combobox', { name: /Select a location/i }));
    await user.click(screen.getByText('Inpatient Ward'));
    await user.click(screen.getByRole('button', { name: /Start visit/i }));

    await waitFor(() => expect(onVisitStarted).toHaveBeenCalledTimes(1));
    expect(onVisitStarted).toHaveBeenCalledWith(expect.objectContaining({ uuid: visitUuid }));
    expect(mockCloseWorkspace.mock.invocationCallOrder[0]).toBeLessThan(onVisitStarted.mock.invocationCallOrder[0]);
  });

  describe('chart active visit store', () => {
    beforeEach(() => {
      mockSetActiveVisit.mockClear();
    });

    it('sets the newly started active visit in the chart store', async () => {
      const user = userEvent.setup();
      mockSaveVisit.mockResolvedValueOnce({
        status: 201,
        data: { uuid: visitUuid, stopDatetime: null, visitType: { display: 'Facility Visit' } },
      } as unknown as FetchResponse<Visit>);

      renderVisitForm();

      await user.click(screen.getByLabelText(/Outpatient visit/i));
      await user.click(screen.getByRole('combobox', { name: /Select a location/i }));
      await user.click(screen.getByText('Inpatient Ward'));
      await user.click(screen.getByRole('button', { name: /Start visit/i }));

      await waitFor(() =>
        expect(mockSetActiveVisit).toHaveBeenCalledWith(expect.objectContaining({ uuid: visitUuid })),
      );
    });

    it('does not set an ended visit in the chart store when editing a past visit', async () => {
      const user = userEvent.setup();
      const onVisitStarted = vi.fn();
      const pastVisit = {
        ...mockVisitWithAttributes,
        startDatetime: dayjs().subtract(3, 'day').toISOString(),
        stopDatetime: dayjs().subtract(2, 'day').toISOString(),
      } as Visit;
      mockUpdateVisit.mockResolvedValueOnce({
        status: 200,
        data: { ...pastVisit, uuid: visitUuid, visitType: { display: 'Facility Visit' } },
      } as unknown as FetchResponse<Visit>);

      render(
        <VisitForm
          {...defaultProps}
          workspaceProps={{ ...defaultProps.workspaceProps, onVisitStarted }}
          windowProps={{ ...defaultProps.windowProps, visitContext: pastVisit }}
        />,
      );

      await user.click(screen.getByRole('button', { name: /Update visit/i }));

      await waitFor(() => expect(onVisitStarted).toHaveBeenCalledTimes(1));
      expect(mockUpdateVisit).toHaveBeenCalled();
      expect(mockSetActiveVisit).not.toHaveBeenCalled();
    });

    it('does not set the visit in the chart store when editing the ongoing visit', async () => {
      const user = userEvent.setup();
      const onVisitStarted = vi.fn();
      const ongoingVisit = {
        ...mockVisitWithAttributes,
        startDatetime: dayjs().subtract(1, 'hour').toISOString(),
        stopDatetime: null,
      } as Visit;
      mockUpdateVisit.mockResolvedValueOnce({
        status: 200,
        data: { ...ongoingVisit, uuid: visitUuid, visitType: { display: 'Facility Visit' } },
      } as unknown as FetchResponse<Visit>);

      render(
        <VisitForm
          {...defaultProps}
          workspaceProps={{ ...defaultProps.workspaceProps, onVisitStarted }}
          windowProps={{ ...defaultProps.windowProps, visitContext: ongoingVisit }}
        />,
      );

      await user.click(screen.getByRole('button', { name: /Update visit/i }));

      await waitFor(() => expect(onVisitStarted).toHaveBeenCalledTimes(1));
      expect(mockUpdateVisit).toHaveBeenCalled();
      expect(mockSetActiveVisit).not.toHaveBeenCalled();
    });

    it('does not set an ended visit in the chart store when creating a past visit', async () => {
      const user = userEvent.setup();
      const onVisitStarted = vi.fn();
      mockSaveVisit.mockResolvedValueOnce({
        status: 201,
        data: {
          uuid: visitUuid,
          startDatetime: dayjs().subtract(3, 'day').toISOString(),
          stopDatetime: dayjs().subtract(2, 'day').toISOString(),
          visitType: { display: 'Facility Visit' },
        },
      } as unknown as FetchResponse<Visit>);

      render(<VisitForm {...defaultProps} workspaceProps={{ ...defaultProps.workspaceProps, onVisitStarted }} />);

      await user.click(screen.getByLabelText(/Outpatient visit/i));
      await user.click(screen.getByRole('combobox', { name: /Select a location/i }));
      await user.click(screen.getByText('Inpatient Ward'));
      await user.click(screen.getByRole('button', { name: /Start visit/i }));

      await waitFor(() => expect(onVisitStarted).toHaveBeenCalledTimes(1));
      expect(mockSetActiveVisit).not.toHaveBeenCalled();
    });
  });

  it('reports no unsaved changes after a successful save, even while callbacks are still pending', async () => {
    const user = userEvent.setup();

    let resolveCallback: () => void;
    const pendingCallback = new Promise<void>((resolve) => {
      resolveCallback = resolve;
    });
    mockOnVisitCreatedOrUpdatedCallback.mockReturnValueOnce(pendingCallback);

    renderVisitForm();

    await user.click(screen.getByLabelText(/Outpatient visit/i));
    const locationPicker = screen.getByRole('combobox', { name: /Select a location/i });
    await user.click(locationPicker);
    await user.click(screen.getByText('Inpatient Ward'));

    await user.click(screen.getByRole('button', { name: /Start visit/i }));

    await waitFor(() => expect(mockSaveVisit).toHaveBeenCalledTimes(1));

    await waitFor(() => {
      const lastCall = mockWorkspace2.mock.lastCall?.[0];
      expect(lastCall?.hasUnsavedChanges).toBe(false);
    });

    resolveCallback();
  });

  it('starts a new visit with attributes upon successful submission of the form', async () => {
    const user = userEvent.setup();

    renderVisitForm();

    const saveButton = screen.getByRole('button', { name: /Start visit/i });

    // Set visit type
    await user.click(screen.getByLabelText(/Outpatient visit/i));

    // Set location
    const locationPicker = screen.getByRole('combobox', { name: /Select a location/i });
    await user.click(locationPicker);
    await user.click(screen.getByText('Inpatient Ward'));

    const punctualityPicker = screen.getByRole('combobox', { name: 'Punctuality (optional)' });
    await user.selectOptions(punctualityPicker, 'On time');

    const insuranceNumberInput = screen.getByRole('textbox', { name: 'Insurance Policy Number (optional)' });
    await user.clear(insuranceNumberInput);
    await user.type(insuranceNumberInput, '183299');

    await user.click(saveButton);

    expect(mockSaveVisit).toHaveBeenCalledTimes(1);
    expect(mockSaveVisit).toHaveBeenCalledWith(
      {
        attributes: [
          {
            attributeType: visitAttributes.punctuality.uuid,
            value: '66cdc0a1-aa19-4676-af51-80f66d78d9eb',
          },
          {
            attributeType: visitAttributes.insurancePolicyNumber.uuid,
            value: '183299',
          },
        ],
        location: mockLocations[1].uuid,
        patient: mockPatient.id,
        visitType: 'some-uuid1',
        startDatetime: null,
        stopDatetime: null,
      },
      expect.any(Object),
    );

    // Attributes should be included in the visit payload, not created separately
    expect(mockCreateVisitAttribute).not.toHaveBeenCalled();

    expect(mockOnVisitCreatedOrUpdatedCallback).toHaveBeenCalled();

    expect(mockCloseWorkspace).toHaveBeenCalled();

    expect(showSnackbar).toHaveBeenCalledTimes(1);
    expect(showSnackbar).toHaveBeenCalledWith({
      isLowContrast: true,
      subtitle: expect.stringContaining('started successfully'),
      kind: 'success',
      title: 'Visit started',
    });
  });

  it('updates visit attributes when editing an existing visit', async () => {
    const user = userEvent.setup();

    renderVisitForm(mockVisitWithAttributes);

    const saveButton = screen.getByRole('button', { name: /Update visit/i });

    // Set visit type
    await user.click(screen.getByLabelText(/Outpatient visit/i));

    // Set location
    const locationPicker = screen.getByRole('combobox', { name: /Select a location/i });
    await user.click(locationPicker);
    await user.click(screen.getByText('Inpatient Ward'));

    const punctualityPicker = screen.getByRole('combobox', { name: 'Punctuality (optional)' });
    await user.selectOptions(punctualityPicker, 'Late');

    const insuranceNumberInput = screen.getByRole('textbox', { name: 'Insurance Policy Number (optional)' });
    await user.clear(insuranceNumberInput);
    await user.type(insuranceNumberInput, '1873290');

    mockUpdateVisit.mockResolvedValue({
      status: 201,
      data: {
        uuid: visitUuid,
        visitType: {
          display: 'Facility Visit',
        },
      },
    } as unknown as FetchResponse<Visit>);

    await user.click(saveButton);

    expect(mockUpdateVisit).toHaveBeenCalledWith(
      mockVisitWithAttributes.uuid,
      expect.objectContaining({
        location: mockLocations[1].uuid,
        visitType: 'some-uuid1',
      }),
      expect.any(Object),
    );
    // Inline attributes must not be included in the update payload because the
    // backend rejects them with a maxOccurs violation. Attributes are managed
    // separately via individual create/update/delete calls for existing visits.
    expect(mockUpdateVisit.mock.calls[0][1]).not.toHaveProperty('attributes');

    expect(mockUpdateVisitAttribute).toHaveBeenCalledTimes(2);
    expect(mockUpdateVisitAttribute).toHaveBeenCalledWith(
      visitUuid,
      'c98e66d7-7db5-47ae-b46f-91a0f3b6dda1',
      '66cdc0a1-aa19-4676-af51-80f66d78d9ec',
    );
    expect(mockUpdateVisitAttribute).toHaveBeenCalledWith(visitUuid, 'd6d7d26a-5975-4f03-8abb-db073c948897', '1873290');

    expect(mockCloseWorkspace).toHaveBeenCalled();
    expect(showSnackbar).toHaveBeenCalledWith({
      isLowContrast: true,
      subtitle: 'Facility Visit updated successfully',
      kind: 'success',
      title: 'Visit details updated',
    });
  });

  it('deletes visit attributes if the value of the field is cleared when editing an existing visit', async () => {
    const user = userEvent.setup();

    renderVisitForm(mockVisitWithAttributes);

    const saveButton = screen.getByRole('button', { name: /Update visit/i });

    // Set visit type
    await user.click(screen.getByLabelText(/Outpatient visit/i));

    // Set location
    const locationPicker = screen.getByRole('combobox', { name: /Select a location/i });
    await user.click(locationPicker);
    await user.click(screen.getByText('Inpatient Ward'));

    const punctualityPicker = screen.getByRole('combobox', { name: 'Punctuality (optional)' });
    await user.selectOptions(punctualityPicker, 'Select an option');

    const insuranceNumberInput = screen.getByRole('textbox', { name: 'Insurance Policy Number (optional)' });
    await user.clear(insuranceNumberInput);

    mockUpdateVisit.mockResolvedValue({
      status: 201,
      data: {
        uuid: visitUuid,
        visitType: {
          display: 'Facility Visit',
        },
      },
    } as unknown as FetchResponse<Visit>);

    await user.click(saveButton);

    expect(mockUpdateVisit).toHaveBeenCalledWith(
      mockVisitWithAttributes.uuid,
      expect.objectContaining({
        location: mockLocations[1].uuid,
        visitType: 'some-uuid1',
      }),
      expect.any(Object),
    );

    expect(mockDeleteVisitAttribute).toHaveBeenCalledTimes(2);
    expect(mockDeleteVisitAttribute).toHaveBeenCalledWith(visitUuid, 'c98e66d7-7db5-47ae-b46f-91a0f3b6dda1');
    expect(mockDeleteVisitAttribute).toHaveBeenCalledWith(visitUuid, 'd6d7d26a-5975-4f03-8abb-db073c948897');

    expect(mockCloseWorkspace).toHaveBeenCalled();

    expect(showSnackbar).toHaveBeenCalledWith({
      isLowContrast: true,
      subtitle: 'Facility Visit updated successfully',
      kind: 'success',
      title: 'Visit details updated',
    });
  });

  describe('date visit attributes', () => {
    const dateAttributeUuid = 'e1f2a3b4-0000-4000-8000-000000000001';
    // A server east of UTC returns the saved date at its own midnight
    const savedDateValue = '2026-10-15T00:00:00.000+0530';
    const visitWithDateAttribute = {
      ...mockVisitWithAttributes,
      attributes: [
        {
          uuid: dateAttributeUuid,
          display: 'Follow-up date: 2026-10-15',
          attributeType: { uuid: visitAttributes.followUpDate.uuid, display: 'Follow-up date' },
          value: savedDateValue,
        },
      ],
    } as unknown as Visit;

    function setDateAttributeConfig(required = false) {
      mockUseConfig.mockReturnValue({
        ...getDefaultsFromConfigSchema(esmPatientChartSchema),
        visitAttributeTypes: [{ uuid: visitAttributes.followUpDate.uuid, required, displayInThePatientBanner: true }],
      });
    }

    const defaultDatePickerMock = mockOpenmrsDatePicker.getMockImplementation();

    beforeEach(() => {
      // Like the real picker, report a cleared input as null, so tests can clear the field with user.clear
      mockOpenmrsDatePicker.mockImplementation(({ id, labelText, value, onChange, invalid, invalidText }) => (
        <>
          <label htmlFor={id}>{labelText}</label>
          <input
            id={id}
            type="text"
            value={value ? dayjs(value as string).format('DD/MM/YYYY') : ''}
            onChange={(evt) => onChange?.(evt.target.value ? dayjs(evt.target.value).toDate() : null)}
          />
          {invalid && <span>{invalidText}</span>}
        </>
      ));
      mockUpdateVisit.mockResolvedValue({
        status: 201,
        data: { uuid: visitUuid, visitType: { display: 'Facility Visit' } },
      } as unknown as FetchResponse<Visit>);
    });

    afterEach(() => {
      mockOpenmrsDatePicker.mockImplementation(defaultDatePickerMock);
    });

    it('starts a new visit with the date attribute as a yyyy-MM-dd value', async () => {
      const user = userEvent.setup();
      setDateAttributeConfig();

      renderVisitForm();

      await user.click(screen.getByLabelText(/Outpatient visit/i));
      await user.click(screen.getByLabelText('Follow-up date (optional)'));
      await user.paste('2026-10-20');
      await user.click(screen.getByRole('button', { name: /Start visit/i }));

      expect(mockSaveVisit).toHaveBeenCalledWith(
        expect.objectContaining({
          attributes: [{ attributeType: visitAttributes.followUpDate.uuid, value: '2026-10-20' }],
        }),
        expect.any(Object),
      );
    });

    it('shows the validation error for a required date attribute', async () => {
      const user = userEvent.setup();
      setDateAttributeConfig(true);

      renderVisitForm();

      await user.click(screen.getByLabelText(/Outpatient visit/i));
      await user.click(screen.getByRole('button', { name: /Start visit/i }));

      expect(screen.getByText('This field is required')).toBeInTheDocument();
      expect(mockSaveVisit).not.toHaveBeenCalled();
    });

    it('shows the saved date in the edit form without shifting the day', () => {
      setDateAttributeConfig();

      renderVisitForm(visitWithDateAttribute);

      expect(screen.getByLabelText('Follow-up date (optional)')).toHaveValue('15/10/2026');
    });

    it('does not update an unchanged date attribute when editing a visit', async () => {
      const user = userEvent.setup();
      setDateAttributeConfig();

      renderVisitForm(visitWithDateAttribute);

      await user.click(screen.getByLabelText(/Outpatient visit/i));
      await user.click(screen.getByRole('button', { name: /Update visit/i }));

      expect(mockUpdateVisit).toHaveBeenCalled();
      expect(mockUpdateVisitAttribute).not.toHaveBeenCalled();
      expect(mockCreateVisitAttribute).not.toHaveBeenCalled();
    });

    it('updates a changed date attribute with a yyyy-MM-dd value when editing a visit', async () => {
      const user = userEvent.setup();
      setDateAttributeConfig();

      renderVisitForm(visitWithDateAttribute);

      await user.click(screen.getByLabelText(/Outpatient visit/i));
      // Select the saved date so the pasted date replaces it
      await user.tripleClick(screen.getByLabelText('Follow-up date (optional)'));
      await user.paste('2026-10-20');
      await user.click(screen.getByRole('button', { name: /Update visit/i }));

      expect(mockUpdateVisitAttribute).toHaveBeenCalledWith(visitUuid, dateAttributeUuid, '2026-10-20');
    });

    it('keeps the required error when a required date attribute is cleared', async () => {
      const user = userEvent.setup();
      setDateAttributeConfig(true);

      renderVisitForm();

      await user.click(screen.getByLabelText(/Outpatient visit/i));
      await user.click(screen.getByLabelText('Follow-up date'));
      await user.paste('2026-10-20');
      await user.clear(screen.getByLabelText('Follow-up date'));
      await user.click(screen.getByRole('button', { name: /Start visit/i }));

      expect(screen.getByText('This field is required')).toBeInTheDocument();
      expect(mockSaveVisit).not.toHaveBeenCalled();
    });

    it('deletes an optional date attribute that is cleared when editing a visit', async () => {
      const user = userEvent.setup();
      setDateAttributeConfig();

      renderVisitForm(visitWithDateAttribute);

      await user.click(screen.getByLabelText(/Outpatient visit/i));
      await user.clear(screen.getByLabelText('Follow-up date (optional)'));
      await user.click(screen.getByRole('button', { name: /Update visit/i }));

      expect(mockDeleteVisitAttribute).toHaveBeenCalledWith(visitUuid, dateAttributeUuid);
    });
  });

  it('renders an error message if there was a problem starting a new visit', async () => {
    const user = userEvent.setup();

    mockSaveVisit.mockRejectedValueOnce({ status: 500, statusText: 'Internal server error' });

    renderVisitForm();

    await user.click(screen.getByLabelText(/Outpatient visit/i));

    const saveButton = screen.getByRole('button', { name: /Start Visit/i });
    const locationPicker = screen.getByRole('combobox', { name: /Select a location/i });
    await user.click(locationPicker);
    await user.click(screen.getByText(/Inpatient Ward/i));

    await user.click(saveButton);

    expect(showSnackbar).toHaveBeenCalledTimes(1);
    expect(showSnackbar).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'error',
        title: 'Error starting visit',
      }),
    );

    expect(mockOnVisitCreatedOrUpdatedCallback).not.toHaveBeenCalled();
    expect(mockCloseWorkspace).not.toHaveBeenCalled();
  });

  it('does not create visit attributes separately when starting a new visit with attributes', async () => {
    const user = userEvent.setup();

    renderVisitForm();

    await user.click(screen.getByLabelText(/Outpatient visit/i));

    const saveButton = screen.getByRole('button', { name: /Start Visit/i });
    const locationPicker = screen.getByRole('combobox', { name: /Select a location/i });
    await user.click(locationPicker);
    await user.click(screen.getByText(/Inpatient Ward/i));

    const punctualityPicker = screen.getByRole('combobox', { name: 'Punctuality (optional)' });
    await user.selectOptions(punctualityPicker, 'On time');

    const insuranceNumberInput = screen.getByRole('textbox', { name: 'Insurance Policy Number (optional)' });
    await user.clear(insuranceNumberInput);
    await user.type(insuranceNumberInput, '183299');

    await user.click(saveButton);

    // Attributes should be included in the saveVisit payload, not created via separate API calls
    expect(mockSaveVisit).toHaveBeenCalledWith(
      expect.objectContaining({
        attributes: expect.arrayContaining([
          { attributeType: visitAttributes.punctuality.uuid, value: '66cdc0a1-aa19-4676-af51-80f66d78d9eb' },
          { attributeType: visitAttributes.insurancePolicyNumber.uuid, value: '183299' },
        ]),
      }),
      expect.any(Object),
    );
    expect(mockCreateVisitAttribute).not.toHaveBeenCalled();
  });

  it('does not create an orphaned visit when the server rejects a new visit with attributes', async () => {
    const user = userEvent.setup();

    mockSaveVisit.mockRejectedValueOnce({ status: 400, statusText: 'Bad Request' });

    renderVisitForm();

    await user.click(screen.getByLabelText(/Outpatient visit/i));

    const saveButton = screen.getByRole('button', { name: /Start Visit/i });
    const locationPicker = screen.getByRole('combobox', { name: /Select a location/i });
    await user.click(locationPicker);
    await user.click(screen.getByText(/Inpatient Ward/i));

    const punctualityPicker = screen.getByRole('combobox', { name: 'Punctuality (optional)' });
    await user.selectOptions(punctualityPicker, 'On time');

    const insuranceNumberInput = screen.getByRole('textbox', { name: 'Insurance Policy Number (optional)' });
    await user.clear(insuranceNumberInput);
    await user.type(insuranceNumberInput, '183299');

    await user.click(saveButton);

    // Attributes are included in the saveVisit payload, so when the visit creation
    // is rejected (e.g. due to overlapping visits), no orphaned visit is created
    // and no separate attribute creation calls are made
    expect(mockSaveVisit).toHaveBeenCalledWith(
      expect.objectContaining({
        attributes: expect.arrayContaining([
          { attributeType: visitAttributes.punctuality.uuid, value: '66cdc0a1-aa19-4676-af51-80f66d78d9eb' },
          { attributeType: visitAttributes.insurancePolicyNumber.uuid, value: '183299' },
        ]),
      }),
      expect.any(Object),
    );
    expect(mockCreateVisitAttribute).not.toHaveBeenCalled();
    expect(mockOnVisitCreatedOrUpdatedCallback).not.toHaveBeenCalled();
    expect(mockCloseWorkspace).not.toHaveBeenCalled();
  });

  it('displays a warning modal if the user attempts to discard the visit form with unsaved changes', async () => {
    const user = userEvent.setup();

    renderVisitForm();

    await user.click(screen.getByLabelText(/Outpatient visit/i));

    const closeButton = screen.getByRole('button', { name: /Discard/i });

    await user.click(closeButton);

    expect(mockCloseWorkspace).toHaveBeenCalled();
  });

  it('renders an inline error notification if an optional visit attribute type field fails to load', async () => {
    mockUseVisitAttributeType.mockReturnValue({
      isLoading: false,
      error: new Error('failed to load'),
      data: visitAttributes.punctuality,
    });

    renderVisitForm();

    expect(screen.getByText(/Part of the form did not load/i)).toBeInTheDocument();
    expect(screen.getByText(/Please refresh to try again/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Start visit/i })).toBeEnabled();
  });

  it('renders an error if a required visit attribute type is not provided', async () => {
    const user = userEvent.setup();

    mockUseConfig.mockReturnValue({
      ...(getDefaultsFromConfigSchema(esmPatientChartSchema) as ChartConfig),
      visitAttributeTypes: [
        {
          uuid: visitAttributes.punctuality.uuid,
          required: true,
          displayInThePatientBanner: true,
        },
      ],
    });

    renderVisitForm();

    const saveButton = screen.getByRole('button', { name: /Start visit/i });

    // Set visit type
    await user.click(screen.getByLabelText(/Outpatient visit/i));

    // Set location
    const locationPicker = screen.getByRole('combobox', { name: /Select a location/i });
    await user.click(locationPicker);
    await user.click(screen.getByText('Inpatient Ward'));
    await user.click(saveButton);

    expect(mockSaveVisit).not.toHaveBeenCalled();
  });

  it('should disable the submit button and display an inline error notification if required visit attribute fields fail to load', async () => {
    mockUseVisitAttributeType.mockReturnValue({
      isLoading: false,
      error: new Error('failed to load'),
      data: visitAttributes.punctuality,
    });

    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(esmPatientChartSchema),
      visitAttributeTypes: [
        {
          uuid: visitAttributes.punctuality.uuid,
          required: true,
          displayInThePatientBanner: true,
        },
      ],
    } as ChartConfig);

    renderVisitForm();

    expect(screen.getByText(/Part of the form did not load/i)).toBeInTheDocument();
    expect(screen.getByText(/Please refresh to try again/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Start visit/i })).toBeDisabled();
  });

  it('shows an active visit warning, hides form fields, and disables submit when overlapping visits are disallowed and an active visit exists', () => {
    mockUseVisit.mockReturnValue({
      activeVisit: { uuid: 'some-active-visit-uuid' } as Visit,
    } as ReturnType<typeof useVisit>);
    mockUseAllowOverlappingVisits.mockReturnValue({ allowOverlappingVisits: false, isLoading: false });

    renderVisitForm();

    expect(screen.getByText(/This patient already has an active visit/i)).toBeInTheDocument();
    expect(screen.getByText(/You must end the current visit before starting a new one/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Start visit/i })).toBeDisabled();

    // Form fields should be hidden
    expect(screen.queryByRole('combobox', { name: /Select a location/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: /Outpatient Visit/i })).not.toBeInTheDocument();
  });

  it('does not show an active visit warning when overlapping visits are allowed', () => {
    mockUseVisit.mockReturnValue({
      activeVisit: { uuid: 'some-active-visit-uuid' } as Visit,
    } as ReturnType<typeof useVisit>);
    mockUseAllowOverlappingVisits.mockReturnValue({ allowOverlappingVisits: true, isLoading: false });

    renderVisitForm();

    expect(screen.queryByText(/This patient already has an active visit/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Start visit/i })).toBeEnabled();
  });

  it('shows active visit warning on the ongoing tab when overlapping visits are disallowed', async () => {
    const user = userEvent.setup();
    mockUseVisit.mockReturnValue({
      activeVisit: { uuid: 'some-active-visit-uuid' } as Visit,
    } as ReturnType<typeof useVisit>);
    mockUseAllowOverlappingVisits.mockReturnValue({ allowOverlappingVisits: false, isLoading: false });

    renderVisitForm();

    await user.click(screen.getByRole('tab', { name: /ongoing/i }));

    expect(screen.getByText(/This patient already has an active visit/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Start visit/i })).toBeDisabled();
  });

  it('does not show active visit warning on the past tab when overlapping visits are disallowed', async () => {
    const user = userEvent.setup();
    mockUseVisit.mockReturnValue({
      activeVisit: { uuid: 'some-active-visit-uuid' } as Visit,
    } as ReturnType<typeof useVisit>);
    mockUseAllowOverlappingVisits.mockReturnValue({ allowOverlappingVisits: false, isLoading: false });

    renderVisitForm();

    await user.click(screen.getByRole('tab', { name: /in the past/i }));

    expect(screen.queryByText(/This patient already has an active visit/i)).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /Select a location/i })).toBeInTheDocument();
  });

  it('disables submit while the active visit lookup is loading', () => {
    mockUseVisit.mockReturnValue({
      activeVisit: null,
      isLoading: true,
    } as ReturnType<typeof useVisit>);
    mockUseAllowOverlappingVisits.mockReturnValue({ allowOverlappingVisits: false, isLoading: false });

    renderVisitForm();

    expect(screen.getByRole('button', { name: /Start visit/i })).toBeDisabled();
  });

  it('does not show an active visit warning when there is no active visit', () => {
    mockUseVisit.mockReturnValue({
      activeVisit: null,
    } as ReturnType<typeof useVisit>);
    mockUseAllowOverlappingVisits.mockReturnValue({ allowOverlappingVisits: false, isLoading: false });

    renderVisitForm();

    expect(screen.queryByText(/This patient already has an active visit/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Start visit/i })).toBeEnabled();
  });

  it('does not show an active visit warning when editing an existing visit', () => {
    mockUseVisit.mockReturnValue({
      activeVisit: { uuid: 'some-active-visit-uuid' } as Visit,
    } as ReturnType<typeof useVisit>);
    mockUseAllowOverlappingVisits.mockReturnValue({ allowOverlappingVisits: false, isLoading: false });

    renderVisitForm(mockPastVisitWithEncounters);

    expect(screen.queryByText(/This patient already has an active visit/i)).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /Select a location/i })).toBeInTheDocument();
  });
});

// Note: For some reason, DatePicker and TimePicker don't get validated properly
// by react hook form + zod when in test. Here, we test validation of
// start / end time fields through the useVisitFormSchemaAndDefaultValues hook instead
describe('useVisitFormSchemaAndDefaultValues', () => {
  beforeEach(() => {
    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(esmPatientChartSchema),
      visitAttributeTypes: [
        {
          uuid: visitAttributes.punctuality.uuid,
          required: false,
          displayInThePatientBanner: true,
        },
        {
          uuid: visitAttributes.insurancePolicyNumber.uuid,
          required: false,
          displayInThePatientBanner: true,
        },
      ],
    });
  });
  it('should validate start and end times', async () => {
    const {
      result: {
        current: { visitFormSchema, defaultValues },
      },
    } = renderHook(() => useVisitFormSchemaAndDefaultValues(mockPastVisitWithEncounters));

    // verify start time set to past end time
    const stopDateTime = dayjs(mockPastVisitWithEncounters.stopDatetime);
    const badStartTimePastStopTime = stopDateTime.add(1, 'hour');
    const badStartTimePastStopTimeFields = convertToDateTimeFields(badStartTimePastStopTime);
    const {
      error: { issues: badStartTimePastStopTimeIssues },
    } = visitFormSchema.safeParse({
      ...defaultValues,
      visitStartDate: badStartTimePastStopTimeFields.date,
      visitStartTime: badStartTimePastStopTimeFields.time,
      visitStartTimeFormat: badStartTimePastStopTimeFields.timeFormat,
    });
    expect(badStartTimePastStopTimeIssues).toContainEqual(
      expect.objectContaining({
        message: 'End time must be after start time', //'Visit start time cannot be in the future'
      }),
    );

    // verify start time set to future
    const badStartTimeInFuture = dayjs().add(1, 'hour');
    const badStartTimeInFutureFields = convertToDateTimeFields(badStartTimeInFuture);
    const {
      error: { issues: badStartTimeInFutureIssues },
    } = visitFormSchema.safeParse({
      ...defaultValues,
      visitStartDate: badStartTimeInFutureFields.date,
      visitStartTime: badStartTimeInFutureFields.time,
      visitStartTimeFormat: badStartTimeInFutureFields.timeFormat,
    });
    expect(badStartTimeInFutureIssues).toContainEqual(
      expect.objectContaining({
        message: 'Start time cannot be in the future',
      }),
    );

    // verify start time set past first encounter time
    const firstEncounterDatetime = dayjs(mockPastVisitWithEncounters.encounters[0].encounterDatetime);
    const badStartTimeAfterEncounterTime = firstEncounterDatetime.add(1, 'minute');
    const badStartTimeAfterEncounterTimeFields = convertToDateTimeFields(badStartTimeAfterEncounterTime);
    const {
      error: { issues: badStartTimeAfterEncounterTimeIssues },
    } = visitFormSchema.safeParse({
      ...defaultValues,
      visitStartDate: badStartTimeAfterEncounterTimeFields.date,
      visitStartTime: badStartTimeAfterEncounterTimeFields.time,
      visitStartTimeFormat: badStartTimeAfterEncounterTimeFields.timeFormat,
    });
    expect(badStartTimeAfterEncounterTimeIssues).toContainEqual(
      expect.objectContaining({
        message: 'Start time must be on or before ' + firstEncounterDatetime.toDate().toLocaleString(),
      }),
    );

    // verify stop time set to future
    const badStopTimeInFuture = dayjs().add(1, 'hour');
    const badStopTimeInFutureFields = convertToDateTimeFields(badStopTimeInFuture);
    const {
      error: { issues: badStopTimeInFutureIssues },
    } = visitFormSchema.safeParse({
      ...defaultValues,
      visitStopDate: badStopTimeInFutureFields.date,
      visitStopTime: badStopTimeInFutureFields.time,
      visitStopTimeFormat: badStopTimeInFutureFields.timeFormat,
    });
    expect(badStopTimeInFutureIssues).toContainEqual(
      expect.objectContaining({
        message: 'End time cannot be in the future',
      }),
    );

    // verify stop time set to before last encounter
    const lastEncounterDatetime = dayjs(mockPastVisitWithEncounters.encounters[1].encounterDatetime);
    const badStopTimeBeforeLastEncounter = lastEncounterDatetime.subtract(1, 'minute');
    const badStopTimeBeforeLastEncounterFields = convertToDateTimeFields(badStopTimeBeforeLastEncounter);
    const {
      error: { issues: badStopTimeBeforeLastEncounterIssues },
    } = visitFormSchema.safeParse({
      ...defaultValues,
      visitStopDate: badStopTimeBeforeLastEncounterFields.date,
      visitStopTime: badStopTimeBeforeLastEncounterFields.time,
      visitStopTimeFormat: badStopTimeBeforeLastEncounterFields.timeFormat,
    });
    expect(badStopTimeBeforeLastEncounterIssues).toContainEqual(
      expect.objectContaining({
        message: 'End time must be on or after ' + lastEncounterDatetime.toDate().toLocaleString(),
      }),
    );
  });

  describe('start / stop ordering for a new past visit', () => {
    // A brand-new visit has no encounters, which isolates the start-before-stop
    // rule from the first / last encounter bounds.
    function parseVisit(start: dayjs.Dayjs, stop: dayjs.Dayjs) {
      const {
        result: {
          current: { visitFormSchema, defaultValues },
        },
      } = renderHook(() => useVisitFormSchemaAndDefaultValues(null));

      const startFields = convertToDateTimeFields(start);
      const stopFields = convertToDateTimeFields(stop);

      return visitFormSchema.safeParse({
        ...defaultValues,
        visitStatus: 'past',
        visitType: mockVisitTypes[0].uuid,
        visitLocation: { display: mockLocations[0].display, uuid: mockLocations[0].uuid },
        visitAttributes: {},
        visitStartDate: startFields.date,
        visitStartTime: startFields.time,
        visitStartTimeFormat: startFields.timeFormat,
        visitStopDate: stopFields.date,
        visitStopTime: stopFields.time,
        visitStopTimeFormat: stopFields.timeFormat,
      });
    }

    it('flags the stop time when the stop time precedes the start time on the same day', () => {
      const day = dayjs().subtract(1, 'day');
      const result = parseVisit(day.hour(15).minute(0), day.hour(13).minute(0));

      expect(result.success).toBe(false);
      expect(result.error.issues).toContainEqual(
        expect.objectContaining({
          message: 'End time must be after start time',
          path: ['visitStopTime'],
        }),
      );
    });

    it('flags the stop date when the stop date precedes the start date', () => {
      const day = dayjs().subtract(1, 'day');
      const result = parseVisit(day.hour(10).minute(0), day.subtract(2, 'day').hour(10).minute(0));

      expect(result.success).toBe(false);
      expect(result.error.issues).toContainEqual(
        expect.objectContaining({
          message: 'End time must be after start time',
          path: ['visitStopDate'],
        }),
      );
    });

    // Equal endpoints have to stay valid: core rejects only a stop *before* the start, and
    // the form's hh:mm fields drop seconds, so a short but real visit can collapse onto a
    // single minute once it is loaded for editing.
    it('accepts a visit whose stop datetime equals its start datetime', () => {
      const day = dayjs().subtract(1, 'day');
      const result = parseVisit(day.hour(10).minute(0), day.hour(10).minute(0));

      expect(result.success).toBe(true);
    });

    it('accepts a visit whose stop datetime is after its start datetime', () => {
      const day = dayjs().subtract(1, 'day');
      const result = parseVisit(day.hour(9).minute(0), day.hour(11).minute(0));

      expect(result.success).toBe(true);
    });
  });

  // The EMR API closes a stale visit that has no non-voided encounters by setting its
  // stopDatetime to its startDatetime. Rejecting equal endpoints would make every such
  // visit unsubmittable the moment it is opened, blocking edits to unrelated fields.
  it('lets a visit closed with stopDatetime equal to startDatetime be re-saved unchanged', () => {
    const closedAt = dayjs().subtract(3, 'day').hour(9).minute(30).second(0).millisecond(0);
    const emrApiClosedVisit = {
      ...mockVisitWithAttributes,
      encounters: [],
      startDatetime: closedAt.toISOString(),
      stopDatetime: closedAt.toISOString(),
    } as unknown as Visit;

    const {
      result: {
        current: { visitFormSchema, defaultValues },
      },
    } = renderHook(() => useVisitFormSchemaAndDefaultValues(emrApiClosedVisit));

    expect(defaultValues.visitStatus).toBe('past');

    const result = visitFormSchema.safeParse({
      ...defaultValues,
      visitType: mockVisitTypes[0].uuid,
      visitLocation: { display: mockLocations[0].display, uuid: mockLocations[0].uuid },
      visitAttributes: {},
    });

    expect(result.success).toBe(true);
  });
});

describe('computeEarliestAllowedStartDate', () => {
  it('returns null when birthdate is null', () => {
    expect(computeEarliestAllowedStartDate(null, false, null)).toBeNull();
  });

  it('returns birthdate at local midnight for non-estimated birthdates', () => {
    const result = computeEarliestAllowedStartDate('1990-06-15', false, 35);
    expect(result).toEqual(new Date(1990, 5, 15));
  });

  it('handles ISO datetime strings as returned by the REST API', () => {
    const result = computeEarliestAllowedStartDate('1979-12-08T00:00:00.000+0530', false, 46);
    expect(result).toEqual(new Date(1979, 11, 8));
  });

  it('applies grace period for estimated birthdate with age 10 (shifts 5 years back)', () => {
    // floor(10 * 0.5) = 5, max(1, 5) = 5
    const result = computeEarliestAllowedStartDate('2015-03-01', true, 10);
    expect(result).toEqual(new Date(2010, 2, 1));
  });

  it('applies minimum 1-year grace period for estimated birthdate with age 1', () => {
    // floor(1 * 0.5) = 0, max(1, 0) = 1
    const result = computeEarliestAllowedStartDate('2024-07-20', true, 1);
    expect(result).toEqual(new Date(2023, 6, 20));
  });

  it('does not apply grace period when birthdateEstimated is false', () => {
    const result = computeEarliestAllowedStartDate('2000-01-01', false, 25);
    expect(result).toEqual(new Date(2000, 0, 1));
  });
});

describe('useVisitFormSchemaAndDefaultValues birthdate validation', () => {
  beforeEach(() => {
    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(esmPatientChartSchema),
      visitAttributeTypes: [],
    });
  });

  it('rejects a start date before the patient birthdate for ongoing visits', () => {
    const earliestAllowed = new Date(1990, 0, 1);
    const {
      result: {
        current: { visitFormSchema, defaultValues },
      },
    } = renderHook(() => useVisitFormSchemaAndDefaultValues(null, earliestAllowed));

    const beforeBirthdate = dayjs(new Date(1989, 11, 31, 10, 0));
    const fields = convertToDateTimeFields(beforeBirthdate);

    const { error } = visitFormSchema.safeParse({
      ...defaultValues,
      visitStatus: 'ongoing',
      visitType: 'some-visit-type-uuid',
      visitStartDate: fields.date,
      visitStartTime: fields.time,
      visitStartTimeFormat: fields.timeFormat,
    });

    expect(error.issues).toContainEqual(
      expect.objectContaining({
        message: "Start date cannot be before the patient's birth date",
      }),
    );
  });

  it('accepts a start date equal to the patient birthdate', () => {
    const earliestAllowed = new Date(1990, 0, 1);
    const {
      result: {
        current: { visitFormSchema, defaultValues },
      },
    } = renderHook(() => useVisitFormSchemaAndDefaultValues(null, earliestAllowed));

    const onBirthdate = dayjs(new Date(1990, 0, 1, 8, 0));
    const fields = convertToDateTimeFields(onBirthdate);

    const { error } = visitFormSchema.safeParse({
      ...defaultValues,
      visitStatus: 'ongoing',
      visitType: 'some-visit-type-uuid',
      visitStartDate: fields.date,
      visitStartTime: fields.time,
      visitStartTimeFormat: fields.timeFormat,
    });

    const birthdateIssues = (error?.issues ?? []).filter((i) => i.message.includes('birth date'));
    expect(birthdateIssues).toHaveLength(0);
  });

  it('accepts a start date within the grace period for estimated birthdates', () => {
    // Patient born 2015-03-01 estimated, age 10 → grace = 5 → earliest = 2010-03-01
    const earliestAllowed = computeEarliestAllowedStartDate('2015-03-01', true, 10);
    const {
      result: {
        current: { visitFormSchema, defaultValues },
      },
    } = renderHook(() => useVisitFormSchemaAndDefaultValues(null, earliestAllowed));

    const withinGrace = dayjs(new Date(2011, 0, 1, 9, 0));
    const fields = convertToDateTimeFields(withinGrace);

    const { error } = visitFormSchema.safeParse({
      ...defaultValues,
      visitStatus: 'ongoing',
      visitType: 'some-visit-type-uuid',
      visitStartDate: fields.date,
      visitStartTime: fields.time,
      visitStartTimeFormat: fields.timeFormat,
    });

    const birthdateIssues = (error?.issues ?? []).filter((i) => i.message.includes('birth date'));
    expect(birthdateIssues).toHaveLength(0);
  });

  it('does not validate birthdate when earliestAllowedStartDate is null', () => {
    const {
      result: {
        current: { visitFormSchema, defaultValues },
      },
    } = renderHook(() => useVisitFormSchemaAndDefaultValues(null, null));

    const veryOldDate = dayjs(new Date(1800, 0, 1, 8, 0));
    const fields = convertToDateTimeFields(veryOldDate);

    const { error } = visitFormSchema.safeParse({
      ...defaultValues,
      visitStatus: 'ongoing',
      visitType: 'some-visit-type-uuid',
      visitStartDate: fields.date,
      visitStartTime: fields.time,
      visitStartTimeFormat: fields.timeFormat,
    });

    const birthdateIssues = (error?.issues ?? []).filter((i) => i.message.includes('birth date'));
    expect(birthdateIssues).toHaveLength(0);
  });

  it('rejects visit start and end dates after the date of death for a deceased patient', () => {
    const deathDate = dayjs().subtract(5, 'day').format('YYYY-MM-DD');
    const latestAllowed = getLatestAllowedVisitDate(deathDate);
    expect(latestAllowed).not.toBeNull();

    const {
      result: {
        current: { visitFormSchema, defaultValues },
      },
    } = renderHook(() => useVisitFormSchemaAndDefaultValues(null, null, true, deathDate));

    expect(defaultValues.visitStatus).toBe('past');
    expect(visitFormSchema.safeParse({ ...defaultValues, visitStatus: 'new' }).success).toBe(false);
    expect(visitFormSchema.safeParse({ ...defaultValues, visitStatus: 'ongoing' }).success).toBe(false);

    const afterDeath = dayjs().subtract(2, 'day');
    const afterFields = convertToDateTimeFields(afterDeath);

    const { error } = visitFormSchema.safeParse({
      ...defaultValues,
      visitStatus: 'past',
      visitType: 'some-visit-type-uuid',
      visitStartDate: afterFields.date,
      visitStartTime: afterFields.time,
      visitStartTimeFormat: afterFields.timeFormat,
      visitStopDate: afterFields.date,
      visitStopTime: afterFields.time,
      visitStopTimeFormat: afterFields.timeFormat,
    });

    expect(error?.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message: "Start date cannot be after the patient's date of death",
          path: ['visitStartDate'],
        }),
        expect.objectContaining({
          message: "End date cannot be after the patient's date of death",
          path: ['visitStopDate'],
        }),
      ]),
    );
  });

  it('accepts a past visit on or before the date of death for a deceased patient', () => {
    const deathDate = dayjs().subtract(5, 'day').format('YYYY-MM-DD');
    const {
      result: {
        current: { visitFormSchema, defaultValues },
      },
    } = renderHook(() => useVisitFormSchemaAndDefaultValues(null, null, true, deathDate));

    const startFields = convertToDateTimeFields(dayjs().subtract(6, 'day').hour(9).minute(0));
    const endFields = convertToDateTimeFields(dayjs().subtract(5, 'day').hour(14).minute(0));

    const result = visitFormSchema.safeParse({
      ...defaultValues,
      visitStatus: 'past',
      visitType: 'some-visit-type-uuid',
      visitStartDate: startFields.date,
      visitStartTime: startFields.time,
      visitStartTimeFormat: startFields.timeFormat,
      visitStopDate: endFields.date,
      visitStopTime: endFields.time,
      visitStopTimeFormat: endFields.timeFormat,
    });

    expect(result.success).toBe(true);
  });

  it('preserves exact timestamp precision for non-midnight deceasedDateTime and flags time fields on the same day', () => {
    const deathDateTime = dayjs().subtract(5, 'day').hour(10).minute(30).second(0).millisecond(0);
    const deathIso = deathDateTime.toISOString();
    expect(getLatestAllowedVisitDate(deathIso)).toEqual(deathDateTime.toDate());

    const {
      result: {
        current: { visitFormSchema, defaultValues },
      },
    } = renderHook(() => useVisitFormSchemaAndDefaultValues(null, null, true, deathIso));

    const afterDeathTimeFields = convertToDateTimeFields(deathDateTime.add(1, 'hour'));
    const { error } = visitFormSchema.safeParse({
      ...defaultValues,
      visitStatus: 'past',
      visitType: 'some-visit-type-uuid',
      visitStartDate: afterDeathTimeFields.date,
      visitStartTime: afterDeathTimeFields.time,
      visitStartTimeFormat: afterDeathTimeFields.timeFormat,
      visitStopDate: afterDeathTimeFields.date,
      visitStopTime: afterDeathTimeFields.time,
      visitStopTimeFormat: afterDeathTimeFields.timeFormat,
    });

    expect(error?.issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          message: "Start time cannot be after the patient's time of death",
          path: ['visitStartTime'],
        }),
        expect.objectContaining({
          message: "End time cannot be after the patient's time of death",
          path: ['visitStopTime'],
        }),
      ]),
    );

    const beforeDeathTimeFields = convertToDateTimeFields(deathDateTime.subtract(1, 'hour'));
    const validResult = visitFormSchema.safeParse({
      ...defaultValues,
      visitStatus: 'past',
      visitType: 'some-visit-type-uuid',
      visitStartDate: beforeDeathTimeFields.date,
      visitStartTime: beforeDeathTimeFields.time,
      visitStartTimeFormat: beforeDeathTimeFields.timeFormat,
      visitStopDate: beforeDeathTimeFields.date,
      visitStopTime: beforeDeathTimeFields.time,
      visitStopTimeFormat: beforeDeathTimeFields.timeFormat,
    });

    expect(validResult.success).toBe(true);
  });
});

describe('Visit form for a deceased patient', () => {
  const fillAndSubmitPastVisit = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByLabelText(/Outpatient visit/i));
    await user.click(screen.getByRole('combobox', { name: /Select a location/i }));
    await user.click(screen.getByText('Inpatient Ward'));
    await user.click(screen.getByRole('button', { name: /Add past visit/i }));
  };

  beforeEach(() => {
    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(esmPatientChartSchema),
      visitAttributeTypes: [],
    });
    mockUseVisitTypes.mockReturnValue(mockVisitTypes);
    mockUseLocations.mockReturnValue(mockLocations);
    mockUseEmrConfiguration.mockReturnValue({
      emrConfiguration: {
        atFacilityVisitType: null,
      },
      isLoadingEmrConfiguration: false,
      errorFetchingEmrConfiguration: null,
      mutateEmrConfiguration: null,
    });
    mockUseDefaultVisitLocation.mockReturnValue(defaultVisitLocation);
    mockUseLayoutType.mockReturnValue('large-desktop');
    mockUsePatient.mockReturnValue({ patient: null, patientUuid: null, isLoading: false, error: null });
    mockSaveVisit.mockClear();
    mockUpdateVisit.mockClear();
    vi.mocked(showSnackbar).mockClear();
  });

  it('restricts deceased patients to past visits and allows saving a past visit before date of death', async () => {
    const user = userEvent.setup();
    const deceasedPatient = {
      ...mockPatient,
      deceasedDateTime: dayjs().subtract(5, 'day').format('YYYY-MM-DD'),
    };
    mockSaveVisit.mockResolvedValueOnce({
      status: 201,
      data: {
        uuid: visitUuid,
        stopDatetime: dayjs().subtract(5, 'day').toISOString(),
        visitType: { display: 'Outpatient visit' },
      },
    } as unknown as FetchResponse<Visit>);

    render(
      <VisitForm
        {...defaultProps}
        windowProps={{
          ...defaultProps.windowProps,
          patient: deceasedPatient,
          patientUuid: deceasedPatient.id,
        }}
      />,
    );

    expect(screen.queryByRole('tab', { name: /new/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /ongoing/i })).not.toBeInTheDocument();
    expect(screen.getByText(/Visit start and end date/i)).toBeInTheDocument();

    await fillAndSubmitPastVisit(user);

    await waitFor(() => expect(mockSaveVisit).toHaveBeenCalledTimes(1));
    expect(mockSaveVisit).toHaveBeenCalledWith(
      expect.objectContaining({
        patient: deceasedPatient.id,
        startDatetime: expect.any(Date),
        stopDatetime: expect.any(Date),
      }),
      expect.any(Object),
    );
    expect(showSnackbar).toHaveBeenCalledWith({
      isLowContrast: true,
      kind: 'success',
      subtitle: 'Outpatient visit added successfully',
      title: 'Past visit added',
    });
  });

  it('shows an error toast for adding a past visit when saving fails for a deceased patient', async () => {
    const user = userEvent.setup();
    const deceasedPatient = {
      ...mockPatient,
      deceasedBoolean: true,
    };
    mockSaveVisit.mockRejectedValueOnce(new Error('Failed to save'));

    render(
      <VisitForm
        {...defaultProps}
        windowProps={{
          ...defaultProps.windowProps,
          patient: deceasedPatient,
          patientUuid: deceasedPatient.id,
        }}
      />,
    );

    expect(screen.queryByRole('tab', { name: /new/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /ongoing/i })).not.toBeInTheDocument();

    await fillAndSubmitPastVisit(user);

    await waitFor(() => expect(showSnackbar).toHaveBeenCalledTimes(1));
    expect(showSnackbar).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'error',
        title: 'Error adding past visit',
      }),
    );
  });

  it('locks deceasedBoolean patients without deceasedDateTime to past visits and saves cleanly', async () => {
    const user = userEvent.setup();
    const deceasedPatient = {
      ...mockPatient,
      deceasedBoolean: true,
    };
    mockSaveVisit.mockResolvedValueOnce({
      status: 201,
      data: {
        uuid: visitUuid,
        stopDatetime: dayjs().toISOString(),
        visitType: { display: 'Outpatient visit' },
      },
    } as unknown as FetchResponse<Visit>);

    render(
      <VisitForm
        {...defaultProps}
        windowProps={{
          ...defaultProps.windowProps,
          patient: deceasedPatient,
          patientUuid: deceasedPatient.id,
        }}
      />,
    );

    expect(screen.queryByRole('tab', { name: /new/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /ongoing/i })).not.toBeInTheDocument();

    await fillAndSubmitPastVisit(user);

    await waitFor(() => expect(mockSaveVisit).toHaveBeenCalledTimes(1));
    expect(showSnackbar).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'success',
        title: 'Past visit added',
      }),
    );
  });

  it('keeps Ongoing / Ended switcher visible when editing an ongoing visit on a deceased patient', async () => {
    const user = userEvent.setup();
    const deathDate = dayjs().subtract(5, 'day').format('YYYY-MM-DD');
    const deceasedPatient = {
      ...mockPatient,
      deceasedDateTime: deathDate,
    };
    const ongoingVisit = {
      ...mockVisitWithAttributes,
      startDatetime: dayjs().subtract(6, 'day').toISOString(),
      stopDatetime: null,
    } as Visit;

    render(
      <VisitForm
        {...defaultProps}
        windowProps={{
          ...defaultProps.windowProps,
          patient: deceasedPatient,
          patientUuid: deceasedPatient.id,
          visitContext: ongoingVisit,
        }}
      />,
    );

    expect(screen.getByRole('tab', { name: /ongoing/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /ended/i })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: /ended/i }));
    expect(screen.getByText(/^End date$/i)).toBeInTheDocument();
  });
});

function renderVisitForm(visitToEdit?: Visit) {
  const props: VisitFormWorkspaceDefinitionProps = {
    ...defaultProps,
    windowProps: {
      ...defaultProps.windowProps,
      visitContext: visitToEdit ?? null,
    },
  };
  return render(<VisitForm {...props} />);
}

describe('Visit form patient header banner', () => {
  beforeEach(() => {
    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(esmPatientChartSchema),
      visitAttributeTypes: [],
    });
    mockUseVisitTypes.mockReturnValue(mockVisitTypes);
    mockUseLocations.mockReturnValue(mockLocations);
    mockUseEmrConfiguration.mockReturnValue({
      emrConfiguration: {
        atFacilityVisitType: null,
      },
      isLoadingEmrConfiguration: false,
      errorFetchingEmrConfiguration: null,
      mutateEmrConfiguration: null,
    });
    mockUseDefaultVisitLocation.mockReturnValue(defaultVisitLocation);
    mockUseLayoutType.mockReturnValue('large-desktop');
    mockUsePatient.mockReturnValue({ patient: null, patientUuid: null, isLoading: false, error: null });
  });

  const hasPatientHeaderSlot = () =>
    mockExtensionSlot.mock.calls.some(([props]) => props.name === 'visit-form-header-slot');

  it('never renders the standard patient header slot', () => {
    mockUseLayoutType.mockReturnValue('tablet');
    renderVisitFormWithPatientHeader();

    expect(mockExtensionSlot.mock.calls.some(([props]) => props.name === 'patient-header-slot')).toBe(false);
  });

  it('shows the visit form header when the group always shows the banner', () => {
    renderVisitFormWithPatientHeader();

    expect(
      mockExtensionSlot.mock.calls.some(
        ([props]) => props.name === 'visit-form-header-slot' && props.state.patientUuid === mockPatient.id,
      ),
    ).toBe(true);
  });

  it('shows the visit form header at every width by default outside the patient chart', () => {
    render(<VisitForm {...defaultProps} groupProps={{}} />);

    expect(hasPatientHeaderSlot()).toBe(true);
  });

  it('shows the visit form header only on tablet in the patient chart', () => {
    const { unmount } = renderVisitForm();
    expect(hasPatientHeaderSlot()).toBe(false);
    unmount();

    mockExtensionSlot.mockClear();
    mockUseLayoutType.mockReturnValue('tablet');
    renderVisitForm();
    expect(hasPatientHeaderSlot()).toBe(true);
  });

  it('does not show the visit form header until the full patient is available', () => {
    const partialPatient = { id: mockPatient.id, birthDate: mockPatient.birthDate } as fhir.Patient;

    renderVisitFormWithPatientHeader({ patient: partialPatient });

    expect(hasPatientHeaderSlot()).toBe(false);
  });

  it('shows the visit form header once the full patient is fetched for a partial patient', () => {
    const partialPatient = { id: mockPatient.id, birthDate: mockPatient.birthDate } as fhir.Patient;
    mockUsePatient.mockReturnValue({
      patient: mockPatient,
      patientUuid: mockPatient.id,
      isLoading: false,
      error: null,
    });

    renderVisitFormWithPatientHeader({ patient: partialPatient });

    expect(
      mockExtensionSlot.mock.calls.some(
        ([props]) =>
          props.name === 'visit-form-header-slot' &&
          props.state.patientUuid === mockPatient.id &&
          props.state.patient === mockPatient,
      ),
    ).toBe(true);
  });

  it('does not filter any extension out of the visit form header slot', () => {
    mockUseLayoutType.mockReturnValue('tablet');
    renderVisitFormWithPatientHeader();

    const headerSlot = mockExtensionSlot.mock.calls.find(([props]) => props.name === 'visit-form-header-slot')?.[0];
    expect(headerSlot.select).toBeUndefined();
  });
});

function renderVisitFormWithPatientHeader(windowProps: Partial<VisitFormWindowProps> = {}) {
  const props: VisitFormWorkspaceDefinitionProps = {
    ...defaultProps,
    windowProps: { ...defaultProps.windowProps, ...windowProps },
    groupProps: { showPatientBanner: 'always' },
  };
  return render(<VisitForm {...props} />);
}
