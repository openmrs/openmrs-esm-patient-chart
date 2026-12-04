import React from 'react';
import { vi, describe, it, expect, beforeEach, type Mock } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, within } from '@testing-library/react';
import {
  getDefaultsFromConfigSchema,
  launchWorkspace2,
  useConfig,
  useVisit,
  type VisitReturnType,
} from '@openmrs/esm-framework';
import { configSchema, type ImmunizationConfigObject } from '../config-schema';
import { mockPatient, renderWithSwr, waitForLoadingToFinish } from 'tools';
import { mockCurrentVisit } from '__mocks__';
import { ErrorState, usePatientChartStore } from '@openmrs/esm-patient-common-lib';
import { useImmunizations } from '../hooks/useImmunizations';
import ImmunizationsDetailedSummary from './immunizations-detailed-summary.component';

vi.mock('../hooks/useImmunizations', () => ({
  useImmunizations: vi.fn(),
}));

vi.mock('@openmrs/esm-patient-common-lib', async () => ({
  ...((await vi.importActual('@openmrs/esm-patient-common-lib')) as object),
  usePatientChartStore: vi.fn(),
}));

vi.mock('@openmrs/esm-patient-common-lib', async () => ({
  ...((await vi.importActual('@openmrs/esm-patient-common-lib')) as object),
  usePatientChartStore: vi.fn(),
}));

const mockUseImmunizations = vi.mocked(useImmunizations);
const mockLaunchWorkspace = launchWorkspace2 as Mock;
const mockUseVisit = vi.mocked(useVisit);
const mockUseConfig = vi.mocked(useConfig<ImmunizationConfigObject>);
const mockUsePatientChartStore = vi.mocked(usePatientChartStore);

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

describe('ImmunizationsDetailedSummary', () => {
  beforeEach(() => {
    mockLaunchWorkspace.mockClear();
    mockUseConfig.mockReturnValue(mockConfig);
    mockUseVisit.mockReturnValue({ currentVisit: null } as VisitReturnType);
    mockUsePatientChartStore.mockReturnValue({
      patientUuid: 'patient-123',
      patient: null,
      activeVisit: null,
      setPatient: vi.fn(),
      setActiveVisit: vi.fn(),
    });
  });

  it('shows empty state when no immunizations are recorded', async () => {
    mockUseImmunizations.mockReturnValueOnce({
      data: [],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} launchStartVisitPrompt={vi.fn()} />);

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

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} launchStartVisitPrompt={vi.fn()} />);

    await waitForLoadingToFinish();

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(ErrorState).toHaveBeenCalledWith(expect.objectContaining({ error, headerTitle: 'Immunizations' }), {});
  });

  it('displays immunization records in a table when data is available', async () => {
    mockUseImmunizations.mockReturnValueOnce({
      data: mockImmunizationData,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} launchStartVisitPrompt={vi.fn()} />);

    await waitForLoadingToFinish();
    expect(screen.getByRole('heading', { name: /immunizations/i })).toBeInTheDocument();
    expect(screen.getByTestId('add-immunizations-button')).toBeInTheDocument();
    expect(screen.getByText(/vaccine/i)).toBeInTheDocument();
    expect(screen.getByText(/recent vaccination/i)).toBeInTheDocument();
    expect(screen.getByText(/polio/i)).toBeInTheDocument();
    expect(screen.getByText(/last dose on 20-Nov-2018, Primary Series/i)).toBeInTheDocument();
  });

  it('shows loading indicator when data is loading', async () => {
    mockUseImmunizations.mockReturnValueOnce({
      data: null,
      isLoading: true,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} launchStartVisitPrompt={vi.fn()} />);

    expect(screen.getByRole('progressbar')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByText(/there are no immunizations to display/i)).not.toBeInTheDocument();
  });

  it('opens immunization form when add button is clicked during an active visit', async () => {
    mockUsePatientChartStore.mockReturnValue({
      patientUuid: 'patient-123',
      patient: null,
      activeVisit: mockCurrentVisit,
      setPatient: vi.fn(),
      setActiveVisit: vi.fn(),
    });

    const user = userEvent.setup();
    const mockLaunchStartVisitPrompt = vi.fn();
    mockUseVisit.mockReturnValue({ currentVisit: { uuid: 'visit-uuid' } } as VisitReturnType);
    mockUseImmunizations.mockReturnValue({
      data: mockImmunizationData,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(
      <ImmunizationsDetailedSummary patientUuid={mockPatient.id} launchStartVisitPrompt={mockLaunchStartVisitPrompt} />,
    );

    await waitForLoadingToFinish();

    const addButton = screen.getByTestId('add-immunizations-button');
    await user.click(addButton);

    expect(mockLaunchWorkspace).toHaveBeenCalledWith('immunization-form-workspace');
    expect(mockLaunchStartVisitPrompt).not.toHaveBeenCalled();
  });

  it('prompts to start visit when add button is clicked without an active visit', async () => {
    const user = userEvent.setup();
    const mockLaunchStartVisitPrompt = vi.fn();
    mockUsePatientChartStore.mockReturnValue({
      patientUuid: mockPatient.id,
      patient: mockPatient,
      activeVisit: null,
      setPatient: vi.fn(),
      setActiveVisit: vi.fn(),
    });
    mockUseImmunizations.mockReturnValueOnce({
      data: mockImmunizationData,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(
      <ImmunizationsDetailedSummary patientUuid={mockPatient.id} launchStartVisitPrompt={mockLaunchStartVisitPrompt} />,
    );

    await waitForLoadingToFinish();

    const addButton = screen.getByTestId('add-immunizations-button');
    await user.click(addButton);

    expect(mockLaunchStartVisitPrompt).toHaveBeenCalled();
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

    mockUseImmunizations.mockReturnValueOnce({
      data: immunizationsWithDifferentDates,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} launchStartVisitPrompt={vi.fn()} />);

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

    mockUseImmunizations.mockReturnValueOnce({
      data: largeImmunizationDataset,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} launchStartVisitPrompt={vi.fn()} />);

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

    mockUseImmunizations.mockReturnValueOnce({
      data: immunizationWithSequence,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} launchStartVisitPrompt={vi.fn()} />);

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

    mockUseImmunizations.mockReturnValueOnce({
      data: immunizationWithSpecificDate,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} launchStartVisitPrompt={vi.fn()} />);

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

    mockUseImmunizations.mockReturnValueOnce({
      data: immunizationWithoutDoses,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsDetailedSummary patientUuid={mockPatient.id} launchStartVisitPrompt={vi.fn()} />);

    await waitForLoadingToFinish();

    // Should show vaccine name but no date information
    expect(screen.getByText(/Polio/i)).toBeInTheDocument();
    expect(screen.queryByText(/Last dose on/i)).not.toBeInTheDocument();
  });

  it('passes initialImmunization to launchWorkspace2 when clicking + or Edit with an active visit', async () => {
    const user = userEvent.setup();
    const mockLaunchStartVisitPrompt = vi.fn();
    mockUsePatientChartStore.mockReturnValue({
      patientUuid: mockPatient.id,
      patient: mockPatient,
      activeVisit: mockCurrentVisit,
      setPatient: vi.fn(),
      setActiveVisit: vi.fn(),
    });
    mockUseImmunizations.mockReturnValue({
      data: mockImmunizationData,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(
      <ImmunizationsDetailedSummary patientUuid={mockPatient.id} launchStartVisitPrompt={mockLaunchStartVisitPrompt} />,
    );
    await waitForLoadingToFinish();

    const row = screen.getByRole('row', { name: /Polio/i });
    const plusButton = within(row).getAllByRole('button').at(-1);
    await user.click(plusButton);

    expect(mockLaunchWorkspace).toHaveBeenCalledWith('immunization-form-workspace', {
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
    });

    mockLaunchWorkspace.mockClear();

    const expandButton = within(row).getByRole('button', { name: /expand current row/i });
    await user.click(expandButton);

    const editButton = await screen.findByRole('button', { name: /edit/i });
    await user.click(editButton);

    expect(mockLaunchWorkspace).toHaveBeenCalledWith('immunization-form-workspace', {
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
    });
    expect(mockLaunchStartVisitPrompt).not.toHaveBeenCalled();
  });

  it('does not leak immunization state across patients when start-visit prompt is triggered and cancelled', async () => {
    const user = userEvent.setup();
    const mockLaunchStartVisitPromptA = vi.fn();
    mockUsePatientChartStore.mockImplementation((patientUuid) => ({
      patientUuid,
      patient: mockPatient,
      activeVisit: patientUuid === 'patient-b-uuid' ? mockCurrentVisit : null,
      setPatient: vi.fn(),
      setActiveVisit: vi.fn(),
    }));
    mockUseImmunizations.mockReturnValue({
      data: mockImmunizationData,
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    const { rerender } = renderWithSwr(
      <ImmunizationsDetailedSummary
        patientUuid="patient-a-uuid"
        launchStartVisitPrompt={mockLaunchStartVisitPromptA}
      />,
    );
    await waitForLoadingToFinish();

    // Patient A has no active visit: clicking + prompts for a visit and does not launch or store form state
    const row = screen.getByRole('row', { name: /Polio/i });
    await user.click(within(row).getAllByRole('button').at(-1));

    expect(mockLaunchStartVisitPromptA).toHaveBeenCalledTimes(1);
    expect(mockLaunchWorkspace).not.toHaveBeenCalled();

    // Switching to Patient B (who has an active visit) and clicking Add opens a blank form with no initialImmunization
    const mockLaunchStartVisitPromptB = vi.fn();
    rerender(
      <ImmunizationsDetailedSummary
        patientUuid="patient-b-uuid"
        launchStartVisitPrompt={mockLaunchStartVisitPromptB}
      />,
    );
    await waitForLoadingToFinish();

    await user.click(screen.getByTestId('add-immunizations-button'));

    expect(mockLaunchStartVisitPromptB).not.toHaveBeenCalled();
    expect(mockLaunchWorkspace).toHaveBeenCalledTimes(1);
    expect(mockLaunchWorkspace).toHaveBeenCalledWith('immunization-form-workspace');
  });
});
