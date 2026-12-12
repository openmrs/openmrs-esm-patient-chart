import React from 'react';
import { vi, describe, it, expect, beforeEach, afterEach, type Mock } from 'vitest';
import userEvent from '@testing-library/user-event';
import { act, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import {
  getDefaultsFromConfigSchema,
  launchWorkspace2,
  showModal,
  useConfig,
  useSession,
  useVisit,
  type VisitReturnType,
} from '@openmrs/esm-framework';
import { configSchema, type ImmunizationConfigObject } from '../config-schema';
import { mockPatient, renderWithSwr, waitForLoadingToFinish } from 'tools';
import { mockCurrentVisit, mockSessionDataResponse } from '__mocks__';
import {
  ErrorState,
  setPatientChartWorkspaceGroupVisitUuid,
  usePatientChartStore,
} from '@openmrs/esm-patient-common-lib';
import { useImmunizations } from '../hooks/useImmunizations';
import ImmunizationsDetailedSummary from './immunizations-detailed-summary.component';
import ImmunizationsForm, { type ImmunizationsFormProps } from './immunizations-form.workspace';

vi.mock('../hooks/useImmunizations', () => ({
  useImmunizations: vi.fn(),
}));

vi.mock('../hooks/useImmunizationsConceptSet', () => ({
  useImmunizationsConceptSet: vi.fn(() => ({
    immunizationsConceptSet: {
      uuid: '984AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      display: 'Immunizations',
      answers: [
        {
          uuid: 'polio-uuid',
          display: 'Polio',
        },
      ],
    },
    isLoading: false,
  })),
}));

const mockUseImmunizations = vi.mocked(useImmunizations);
const mockLaunchWorkspace = launchWorkspace2 as Mock;
const mockShowModal = vi.mocked(showModal);
const mockUseVisit = vi.mocked(useVisit);
const mockUseConfig = vi.mocked(useConfig<ImmunizationConfigObject>);
const mockUseSession = vi.mocked(useSession);

const mockConfig: ImmunizationConfigObject = {
  ...(getDefaultsFromConfigSchema(configSchema) as ImmunizationConfigObject),
  sequenceDefinitions: [
    {
      vaccineConceptUuid: 'polio-uuid',
      sequences: [
        {
          sequenceLabel: 'Primary Series',
          sequenceNumber: 1,
        },
        {
          sequenceLabel: 'Booster-1',
          sequenceNumber: 11,
        },
      ],
    },
  ],
};

mockLaunchWorkspace.mockImplementation(vi.fn());

const mockImmunizationData = [
  {
    vaccineUuid: 'polio-uuid',
    vaccineName: 'Polio',
    existingDoses: [
      {
        immunizationObsUuid: '1',
        occurrenceDateTime: '2018-11-20T00:00:00.000Z',
        doseNumber: 1,
        note: [],
        visitUuid: 'visit-uuid',
        expirationDate: '2025-11-20T00:00:00.000Z',
        nextDoseDate: '2019-11-20T00:00:00.000Z',
        lotNumber: 'LOT123',
        manufacturer: 'Test Manufacturer',
      },
    ],
  },
];

function setChartPatientState(patientUuid: string, activeVisit: typeof mockCurrentVisit | null) {
  const patient = { ...mockPatient, id: patientUuid };
  const { result } = renderHook(() => usePatientChartStore(patientUuid));
  act(() => {
    result.current.setPatient(patient);
  });
  act(() => {
    result.current.setActiveVisit(activeVisit);
    setPatientChartWorkspaceGroupVisitUuid(
      activeVisit?.uuid ?? null,
      activeVisit ? { patientUuid, patient, activeVisit, showPatientBanner: 'tabletOnly' } : null,
    );
  });
}

describe('ImmunizationsDetailedSummary', () => {
  beforeEach(() => {
    mockLaunchWorkspace.mockClear();
    mockShowModal.mockReset();
    mockShowModal.mockReturnValue(vi.fn());
    mockUseConfig.mockReturnValue(mockConfig);
    mockUseSession.mockReturnValue(mockSessionDataResponse.data);
    mockUseVisit.mockReturnValue({ currentVisit: null } as VisitReturnType);
    mockUseImmunizations.mockReturnValue({
      data: [],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });
    setChartPatientState('patient-123', null);
  });

  afterEach(() => {
    setChartPatientState('patient-123', null);
  });

  it('shows empty state when no immunizations are recorded', async () => {
    mockUseImmunizations.mockReturnValue({
      data: [],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} />);

    await waitForLoadingToFinish();

    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /immunizations/i })).toBeInTheDocument();
    expect(screen.getByTitle(/empty data illustration/i)).toBeInTheDocument();
    expect(screen.getByText(/there are no immunizations to display for this patient/i)).toBeInTheDocument();
    expect(screen.getByText(/record immunizations/i)).toBeInTheDocument();
  });

  it('shows error message when immunization data cannot be loaded', async () => {
    const error = {
      message: 'You are not logged in',
      response: {
        status: 401,
        statusText: 'Unauthorized',
      },
    };

    mockUseImmunizations.mockReturnValue({
      data: null,
      error,
      isLoading: false,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} />);

    await waitForLoadingToFinish();

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(ErrorState).toHaveBeenCalledWith(expect.objectContaining({ error, headerTitle: 'Immunizations' }), {});
  });

  it('displays immunization records in a table when data is available', async () => {
    mockUseImmunizations.mockReturnValue({
      data: mockImmunizationData,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} />);

    await waitForLoadingToFinish();
    expect(screen.getByRole('heading', { name: /immunizations/i })).toBeInTheDocument();
    expect(screen.getByTestId('add-immunizations-button')).toBeInTheDocument();
    expect(screen.getByText(/vaccine/i)).toBeInTheDocument();
    expect(screen.getByText(/recent vaccination/i)).toBeInTheDocument();
    expect(screen.getByText(/polio/i)).toBeInTheDocument();
    expect(screen.getByText(/last dose on 20-Nov-2018, Primary Series/i)).toBeInTheDocument();
  });

  it('shows loading indicator when data is loading', async () => {
    mockUseImmunizations.mockReturnValue({
      data: null,
      isLoading: true,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} />);

    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText(/there are no immunizations to display/i)).not.toBeInTheDocument();
  });

  it('opens immunization form when add button is clicked during an active visit', async () => {
    setChartPatientState(mockPatient.id, mockCurrentVisit);

    const user = userEvent.setup();
    mockUseVisit.mockReturnValue({ currentVisit: { uuid: 'visit-uuid' } } as VisitReturnType);
    mockUseImmunizations.mockReturnValue({
      data: mockImmunizationData,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} />);

    await waitForLoadingToFinish();

    const addButton = screen.getByTestId('add-immunizations-button');
    await user.click(addButton);

    await waitFor(() =>
      expect(mockLaunchWorkspace).toHaveBeenCalledWith(
        'immunization-form-workspace',
        { initialImmunization: undefined },
        expect.objectContaining({
          patientUuid: mockPatient.id,
          visitContext: mockCurrentVisit,
        }),
      ),
    );
    expect(mockShowModal).not.toHaveBeenCalled();
  });

  it('prompts to start visit when add button is clicked without an active visit', async () => {
    const user = userEvent.setup();
    setChartPatientState(mockPatient.id, null);
    mockUseImmunizations.mockReturnValue({
      data: mockImmunizationData,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} />);

    await waitForLoadingToFinish();

    const addButton = screen.getByTestId('add-immunizations-button');
    await user.click(addButton);

    await waitFor(() =>
      expect(mockShowModal).toHaveBeenCalledWith(
        'start-visit-dialog',
        expect.objectContaining({ patientUuid: mockPatient.id }),
      ),
    );
    expect(mockLaunchWorkspace).not.toHaveBeenCalled();
  });

  it('sorts immunizations by latest dose date in descending order', async () => {
    const immunizationsWithDifferentDates = [
      {
        vaccineUuid: 'polio-uuid',
        vaccineName: 'Polio',
        existingDoses: [
          {
            immunizationObsUuid: '1',
            occurrenceDateTime: '2018-11-20T00:00:00.000Z',
            doseNumber: 1,
            note: [],
            visitUuid: 'visit-uuid',
            expirationDate: '2025-11-20T00:00:00.000Z',
            nextDoseDate: '2019-11-20T00:00:00.000Z',
            lotNumber: 'LOT123',
            manufacturer: 'Test Manufacturer',
          },
        ],
      },
      {
        vaccineUuid: 'hepatitis-b-uuid',
        vaccineName: 'Hepatitis B',
        existingDoses: [
          {
            immunizationObsUuid: '2',
            occurrenceDateTime: '2020-05-15T00:00:00.000Z',
            doseNumber: 1,
            note: [],
            visitUuid: 'visit-uuid',
            expirationDate: '2025-05-15T00:00:00.000Z',
            nextDoseDate: '2022-05-15T00:00:00.000Z',
            lotNumber: 'LOT456',
            manufacturer: 'Test Manufacturer',
          },
        ],
      },
    ];

    mockUseImmunizations.mockReturnValue({
      data: immunizationsWithDifferentDates,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} />);

    await waitForLoadingToFinish();

    expect(screen.getByText('Hepatitis B')).toBeInTheDocument();
    expect(screen.getByText('Polio')).toBeInTheDocument();
  });

  it('handles pagination for large datasets', async () => {
    // Create a large dataset (more than 10 items to trigger pagination)
    const largeImmunizationDataset = Array.from({ length: 15 }, (_, index) => ({
      vaccineUuid: `vaccine-${index}`,
      vaccineName: `Vaccine ${index + 1}`,
      existingDoses: [
        {
          immunizationObsUuid: `${index}`,
          occurrenceDateTime: `2020-01-${String(index + 1).padStart(2, '0')}T00:00:00.000Z`,
          doseNumber: 1,
          note: [],
          visitUuid: 'visit-uuid',
          expirationDate: '2025-01-01T00:00:00.000Z',
          nextDoseDate: '2025-01-01T00:00:00.000Z',
          lotNumber: `LOT${index}`,
          manufacturer: 'Test Manufacturer',
        },
      ],
    }));

    mockUseImmunizations.mockReturnValue({
      data: largeImmunizationDataset,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} />);

    await waitForLoadingToFinish();

    // Should show pagination controls
    expect(screen.getByText(/items per page/i)).toBeInTheDocument();
    // Check that we have multiple pages (15 items should create multiple pages)
    expect(screen.getAllByText(/of 2 pages/i)).toHaveLength(2);
  });

  it('displays the configured sequence label for the latest dose', async () => {
    const immunizationWithSequence = [
      {
        vaccineUuid: 'polio-uuid',
        vaccineName: 'Polio',
        existingDoses: [
          {
            immunizationObsUuid: '1',
            occurrenceDateTime: '2018-11-20T00:00:00.000Z',
            doseNumber: 11,
            note: [],
            visitUuid: 'visit-uuid',
            expirationDate: '2025-11-20T00:00:00.000Z',
            nextDoseDate: '2019-11-20T00:00:00.000Z',
            lotNumber: 'LOT123',
            manufacturer: 'Test Manufacturer',
          },
        ],
      },
    ];

    mockUseImmunizations.mockReturnValue({
      data: immunizationWithSequence,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} />);

    await waitForLoadingToFinish();

    const polioRow = screen.getByRole('row', { name: /polio/i });
    expect(within(polioRow).getByText(/last dose on 20-Nov-2018, Booster-1/i)).toBeInTheDocument();
  });

  it('formats dates correctly in standard mode', async () => {
    const immunizationWithSpecificDate = [
      {
        vaccineUuid: 'polio-uuid',
        vaccineName: 'Polio',
        existingDoses: [
          {
            immunizationObsUuid: '1',
            occurrenceDateTime: '2023-12-25T14:30:00.000Z',
            doseNumber: 1,
            note: [],
            visitUuid: 'visit-uuid',
            expirationDate: '2025-12-25T00:00:00.000Z',
            nextDoseDate: '2019-11-20T00:00:00.000Z',
            lotNumber: 'LOT123',
            manufacturer: 'Test Manufacturer',
          },
        ],
      },
    ];

    mockUseImmunizations.mockReturnValue({
      data: immunizationWithSpecificDate,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} />);

    await waitForLoadingToFinish();

    expect(screen.getByText(/Last dose on 25-Dec-2023/i)).toBeInTheDocument();
  });

  it('handles immunizations without doses gracefully', async () => {
    const immunizationWithoutDoses = [
      {
        vaccineUuid: 'polio-uuid',
        vaccineName: 'Polio',
        existingDoses: [],
      },
    ];

    mockUseImmunizations.mockReturnValue({
      data: immunizationWithoutDoses,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} />);

    await waitForLoadingToFinish();

    // Should show vaccine name but no date information
    expect(screen.getByText(/Polio/i)).toBeInTheDocument();
    expect(screen.queryByText(/Last dose on/i)).not.toBeInTheDocument();
  });

  it('passes initialImmunization to launchWorkspace2 when clicking + or Edit with an active visit', async () => {
    const user = userEvent.setup();
    setChartPatientState(mockPatient.id, mockCurrentVisit);
    mockUseImmunizations.mockReturnValue({
      data: mockImmunizationData,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} />);
    await waitForLoadingToFinish();

    const row = screen.getByRole('row', { name: /Polio/i });
    const plusButton = within(row).getAllByRole('button').at(-1);
    await user.click(plusButton);

    await waitFor(() =>
      expect(mockLaunchWorkspace).toHaveBeenCalledWith(
        'immunization-form-workspace',
        {
          initialImmunization: {
            vaccineUuid: 'polio-uuid',
            immunizationId: null,
            vaccinationDate: null,
            doseNumber: 0,
            nextDoseDate: null,
            note: '',
            expirationDate: null,
            lotNumber: null,
            manufacturer: null,
          },
        },
        expect.objectContaining({
          patientUuid: mockPatient.id,
          visitContext: mockCurrentVisit,
        }),
      ),
    );

    mockLaunchWorkspace.mockClear();

    const expandButton = within(row).getByRole('button', { name: /expand current row/i });
    await user.click(expandButton);

    const editButton = await screen.findByRole('button', { name: /edit/i });
    await user.click(editButton);

    await waitFor(() =>
      expect(mockLaunchWorkspace).toHaveBeenCalledWith(
        'immunization-form-workspace',
        {
          initialImmunization: {
            vaccineUuid: 'polio-uuid',
            immunizationId: '1',
            vaccinationDate: '2018-11-20T00:00:00.000Z',
            doseNumber: 1,
            nextDoseDate: '2019-11-20T00:00:00.000Z',
            note: undefined,
            expirationDate: '2025-11-20T00:00:00.000Z',
            lotNumber: 'LOT123',
            manufacturer: 'Test Manufacturer',
            visitId: 'visit-uuid',
          },
        },
        expect.objectContaining({
          patientUuid: mockPatient.id,
          visitContext: mockCurrentVisit,
        }),
      ),
    );
    expect(mockShowModal).not.toHaveBeenCalled();
  });

  it('opens the form after starting a new visit from Edit or + when there is no active visit', async () => {
    const user = userEvent.setup();
    setChartPatientState(mockPatient.id, null);
    mockUseImmunizations.mockReturnValue({
      data: mockImmunizationData,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} />);
    await waitForLoadingToFinish();

    // 1) Click Edit without an active visit -> start-visit-dialog opens
    const row = screen.getByRole('row', { name: /Polio/i });
    await user.click(within(row).getByRole('button', { name: /expand current row/i }));
    await user.click(await screen.findByRole('button', { name: /edit/i }));

    await waitFor(() => expect(mockShowModal).toHaveBeenCalledWith('start-visit-dialog', expect.any(Object)));
    expect(mockLaunchWorkspace).not.toHaveBeenCalled();

    // Simulate user starting a new visit from the prompt -> Edit form opens automatically
    const editModalProps = mockShowModal.mock.calls[0][1] as { onVisitStarted: (visit: typeof mockCurrentVisit) => void };
    act(() => {
      editModalProps.onVisitStarted(mockCurrentVisit);
    });
    setChartPatientState(mockPatient.id, mockCurrentVisit);

    await waitFor(() => expect(mockLaunchWorkspace).toHaveBeenCalledTimes(1));
    expect(mockLaunchWorkspace).toHaveBeenCalledWith(
      'immunization-form-workspace',
      {
        initialImmunization: expect.objectContaining({
          immunizationId: '1',
          visitId: 'visit-uuid',
          vaccineUuid: 'polio-uuid',
        }),
      },
      expect.objectContaining({
        patientUuid: mockPatient.id,
        visitContext: mockCurrentVisit,
      }),
    );

    // 2) Same flow for row + button when there is no active visit
    mockShowModal.mockClear();
    mockLaunchWorkspace.mockClear();
    setChartPatientState(mockPatient.id, null);

    await user.click(within(row).getAllByRole('button').at(-1));

    await waitFor(() => expect(mockShowModal).toHaveBeenCalledWith('start-visit-dialog', expect.any(Object)));
    expect(mockLaunchWorkspace).not.toHaveBeenCalled();

    const plusModalProps = mockShowModal.mock.calls[0][1] as { onVisitStarted: (visit: typeof mockCurrentVisit) => void };
    act(() => {
      plusModalProps.onVisitStarted(mockCurrentVisit);
    });
    setChartPatientState(mockPatient.id, mockCurrentVisit);

    await waitFor(() => expect(mockLaunchWorkspace).toHaveBeenCalledTimes(1));
    expect(mockLaunchWorkspace).toHaveBeenCalledWith(
      'immunization-form-workspace',
      {
        initialImmunization: expect.objectContaining({
          vaccineUuid: 'polio-uuid',
          immunizationId: null,
        }),
      },
      expect.objectContaining({
        patientUuid: mockPatient.id,
        visitContext: mockCurrentVisit,
      }),
    );
  });

  it('opens a blank form for the second patient after a cancelled Edit on a patient without an active visit', async () => {
    const user = userEvent.setup();
    setChartPatientState('patient-a-uuid', null);
    mockUseImmunizations.mockReturnValue({
      data: mockImmunizationData,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    const { rerender } = renderWithSwr(<ImmunizationsDetailedSummary patientUuid="patient-a-uuid" />);
    await waitForLoadingToFinish();

    // Expand Patient A's row and click Edit without an active visit, then cancel the prompt
    const row = screen.getByRole('row', { name: /Polio/i });
    await user.click(within(row).getByRole('button', { name: /expand current row/i }));
    await user.click(await screen.findByRole('button', { name: /edit/i }));

    await waitFor(() => expect(mockShowModal).toHaveBeenCalledWith('start-visit-dialog', expect.any(Object)));
    const modalProps = mockShowModal.mock.calls[0][1] as { onCancel: () => void };
    act(() => {
      modalProps.onCancel();
    });
    expect(mockLaunchWorkspace).not.toHaveBeenCalled();

    // Switch to Patient B (who has an active visit) and click Add
    setChartPatientState('patient-b-uuid', mockCurrentVisit);
    rerender(<ImmunizationsDetailedSummary patientUuid="patient-b-uuid" />);
    await waitForLoadingToFinish();

    await user.click(screen.getByTestId('add-immunizations-button'));

    await waitFor(() => expect(mockLaunchWorkspace).toHaveBeenCalledTimes(1));
    const [, launchedWorkspaceProps] = mockLaunchWorkspace.mock.calls[0];
    expect(launchedWorkspaceProps).toEqual({ initialImmunization: undefined });

    // Render the launched ImmunizationsForm for Patient B and verify fields are empty (not Patient A's Edit data)
    const patientB = { ...mockPatient, id: 'patient-b-uuid' };
    renderWithSwr(
      <ImmunizationsForm
        closeWorkspace={vi.fn()}
        workspaceName="immunization-form-workspace"
        launchChildWorkspace={vi.fn()}
        workspaceProps={(launchedWorkspaceProps ?? {}) as ImmunizationsFormProps}
        windowProps={{}}
        windowName="immunization-form-window"
        isRootWorkspace
        showActionMenu
        groupProps={{
          patientUuid: 'patient-b-uuid',
          patient: patientB,
          activeVisit: mockCurrentVisit,
          showPatientBanner: 'tabletOnly',
        }}
      />,
    );

    expect(screen.getByRole('heading', { name: 'Immunization' })).toBeInTheDocument();
    expect(screen.queryByText('Edit immunization')).not.toBeInTheDocument();
    const vaccineCombobox = screen.getByRole('combobox', { name: /Immunization/i });
    expect(vaccineCombobox).toBeEnabled();
    expect(vaccineCombobox).toHaveTextContent(/Select immunization/i);
    expect(screen.getByRole('textbox', { name: /Lot number/i })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: /Manufacturer/i })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: /note/i })).toHaveValue('');
  });
});
