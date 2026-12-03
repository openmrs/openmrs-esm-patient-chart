import React from 'react';
import { vi, describe, it, expect, beforeEach, type Mock } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  type AssignedExtension,
  ExtensionSlot,
  getConfig,
  getDefaultsFromConfigSchema,
  useAssignedExtensions,
  useConfig,
} from '@openmrs/esm-framework';
import { mockEncounterTypes, visitOverviewDetailMockData } from '__mocks__';
import { mockPatient, renderWithSwr, waitForLoadingToFinish } from 'tools';
import { esmPatientChartSchema, type ChartConfig } from '../../config-schema';
import { moduleName } from '../../constants';
import MedicationSummary from './past-visits-components/medications-summary.component';
import NotesSummary from './past-visits-components/notes-summary.component';
import TestsSummary from './past-visits-components/tests-summary.component';
import VisitCompletedFormsTable from './past-visits-components/encounters-table/visit-completed-forms-table.component';
import VisitTimeline from './single-visit-details/visit-timeline/visit-timeline.component';
import VisitDetailOverview from './visit-detail-overview.component';
import { usePaginatedVisits } from './visit.resource';
import {
  useEncounterTypes,
  usePaginatedEncounters,
  useAllEncounters,
} from './past-visits-components/encounters-table/encounters-table.resource';

const mockGetConfig = getConfig as Mock;
const mockUseConfig = vi.mocked(useConfig<ChartConfig>);
const mockUseAssignedExtensions = vi.mocked(useAssignedExtensions);
const mockExtensionSlot = vi.mocked(ExtensionSlot);

const panelComponents: Record<string, React.ComponentType<any>> = {
  'visit-summary-timeline-panel': VisitTimeline,
  'visit-summary-notes-panel': NotesSummary,
  'visit-summary-tests-panel': TestsSummary,
  'visit-summary-medications-panel': MedicationSummary,
  'visit-summary-completed-forms-panel': VisitCompletedFormsTable,
};

const defaultPanelExtensions = [
  {
    id: 'visit-summary-timeline-panel',
    name: 'visit-summary-timeline-panel',
    moduleName,
    meta: { title: 'Timeline' },
    config: {},
  },
  {
    id: 'visit-summary-notes-panel',
    name: 'visit-summary-notes-panel',
    moduleName,
    meta: { title: 'Notes' },
    config: {},
  },
  {
    id: 'visit-summary-tests-panel',
    name: 'visit-summary-tests-panel',
    moduleName,
    meta: { title: 'Tests' },
    config: {},
  },
  {
    id: 'visit-summary-medications-panel',
    name: 'visit-summary-medications-panel',
    moduleName,
    meta: { title: 'Medications' },
    config: {},
  },
  {
    id: 'visit-summary-completed-forms-panel',
    name: 'visit-summary-completed-forms-panel',
    moduleName,
    meta: { title: 'Completed forms' },
    config: {},
  },
] as unknown as Array<AssignedExtension>;

beforeEach(() => {
  mockUseAssignedExtensions.mockReturnValue(defaultPanelExtensions);
  mockExtensionSlot.mockImplementation(({ name, select, children }) => {
    if (name === 'visit-summary-panels') {
      const selected = select ? select(defaultPanelExtensions) : defaultPanelExtensions;
      const state = React.isValidElement(children) ? (children.props as { state?: Record<string, unknown> }).state : {};
      return (
        <>
          {selected.map((ext) => {
            const PanelComponent = panelComponents[ext.name];
            return PanelComponent ? <PanelComponent key={ext.id} {...state} /> : null;
          })}
        </>
      );
    }
    return typeof children === 'function' ? <></> : <>{children}</>;
  });
});

const mockUseAllEncounters = vi.fn(useAllEncounters).mockReturnValue({
  data: [],
  isLoading: false,
  error: undefined,
} as any);

const mockPaginatedVisitsData: ReturnType<typeof usePaginatedVisits> = {
  data: visitOverviewDetailMockData.data.results,
  error: null,
  mutate: vi.fn(),
  isValidating: false,
  isLoading: false,
  totalPages: 1,
  totalCount: 1,
  currentPage: 1,
  currentPageSize: 10,
  paginated: false,
  showNextButton: false,
  showPreviousButton: false,
  goTo: vi.fn(),
  goToNext: vi.fn(),
  goToPrevious: vi.fn(),
};
vi.mock('./visit.resource', async () => ({
  ...((await vi.importActual('./visit.resource')) as object),
  usePaginatedVisits: vi.fn().mockImplementation(() => mockPaginatedVisitsData),
}));
const mockUsePaginatedVisits = vi.mocked(usePaginatedVisits);

const mockUsePaginatedEncounters = vi.fn(usePaginatedEncounters).mockReturnValue({
  error: null,
  mutate: vi.fn(),
  isValidating: false,
  isLoading: false,
  data: [],
  totalPages: 0,
  totalCount: 0,
  currentPage: 0,
  currentPageSize: undefined,
  paginated: false,
  showNextButton: false,
  showPreviousButton: false,
  goTo: undefined,
  goToNext: undefined,
  goToPrevious: undefined,
});

const mockUseEncounterTypes = vi.fn(useEncounterTypes).mockReturnValue({
  data: mockEncounterTypes,
  totalCount: mockEncounterTypes.length,
  hasMore: false,
  loadMore: vi.fn(),
  error: undefined,
  mutate: vi.fn(),
  isValidating: false,
  isLoading: false,
  nextUri: '',
});

vi.mock('./past-visits-components/encounters-table/encounters-table.resource', async () => ({
  ...((await vi.importActual('./past-visits-components/encounters-table/encounters-table.resource')) as object),
  usePaginatedEncounters: () => mockUsePaginatedEncounters('patient-uuid', null, 10),
  useAllEncounters: () => mockUseAllEncounters('patient-uuid', null),
  useEncounterTypes: () => mockUseEncounterTypes(),
}));

describe('VisitDetailOverview', () => {
  it('renders an empty state view if encounters data is unavailable', async () => {
    mockUsePaginatedVisits.mockReturnValueOnce({
      ...mockPaginatedVisitsData,
      data: [],
    });
    mockGetConfig.mockResolvedValue({ htmlFormEntryForms: [] });

    renderWithSwr(<VisitDetailOverview patientUuid={mockPatient.id} patient={mockPatient} />);

    await waitForLoadingToFinish();

    // visits table view
    expect(screen.getByRole('heading', { name: /past visits/i })).toBeInTheDocument();
    expect(screen.getAllByTitle(/Empty data illustration/i)[0]).toBeInTheDocument();
    expect(screen.getAllByText(/There are no visits to display for this patient/i)[0]).toBeInTheDocument();
  });

  it('renders an error state view if there was a problem fetching visit data', async () => {
    const error = {
      message: 'Unauthorized',
      response: {
        status: 401,
        statusText: 'Unauthorized',
      },
    };
    mockUsePaginatedVisits.mockReturnValue({
      ...mockPaginatedVisitsData,
      data: null,
      error,
    });

    renderWithSwr(<VisitDetailOverview patientUuid={mockPatient.id} patient={mockPatient} />);

    await waitForLoadingToFinish();

    // visits table view
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getAllByText(/visits/i)[0]).toBeInTheDocument();
    expect(screen.getByText(/Error State/i)).toBeInTheDocument();
  });

  it(`renders a summary of the patient's visits and encounters when data is available and showAllEncountersTab is true`, async () => {
    const user = userEvent.setup();
    mockGetConfig.mockResolvedValue({ htmlFormEntryForms: [] });
    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(esmPatientChartSchema),
      showAllEncountersTab: true,
    });
    mockUsePaginatedVisits.mockReturnValue(mockPaginatedVisitsData);

    renderWithSwr(<VisitDetailOverview patientUuid={mockPatient.id} patient={mockPatient} />);

    await waitForLoadingToFinish();

    const allEncountersTab = screen.getByRole('tab', { name: /All encounters/i });
    const visitsTab = screen.getByRole('tab', { name: /visit/i });

    expect(visitsTab).toBeInTheDocument();
    expect(allEncountersTab).toBeInTheDocument();
    expect(visitsTab).toHaveAttribute('aria-selected', 'true');
    expect(allEncountersTab).toHaveAttribute('aria-selected', 'false');

    await user.click(screen.getByRole('button', { name: /expand current row/i }));
    expect(screen.getByRole('tab', { name: /notes/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /tests/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /medications/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /timeline/i })).toBeInTheDocument();

    expect(screen.getByText(/no diagnoses found/i)).toBeInTheDocument();
    expect(screen.getByText(/There are no notes to display for this patient/i)).toBeInTheDocument();
    expect(screen.getByText(/There are no medications to display for this patient/i)).toBeInTheDocument();

    await user.click(allEncountersTab);

    expect(allEncountersTab).toHaveAttribute('aria-selected', 'true');
    expect(visitsTab).toHaveAttribute('aria-selected', 'false');
  });

  it('should render only the visit summary tab when showAllEncountersTab is false', async () => {
    const user = userEvent.setup();
    mockGetConfig.mockResolvedValue({ htmlFormEntryForms: [] });
    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(esmPatientChartSchema),
      showAllEncountersTab: false,
    });
    mockUsePaginatedVisits.mockReturnValue(mockPaginatedVisitsData);

    renderWithSwr(<VisitDetailOverview patientUuid={mockPatient.id} patient={mockPatient} />);

    await waitForLoadingToFinish();

    const visitsTab = screen.getByRole('tab', { name: /visits/i });

    expect(visitsTab).toBeInTheDocument();
    expect(visitsTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText('/All encounters/i')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /expand current row/i }));
    expect(screen.getByRole('tab', { name: /notes/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /tests/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /medications/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /timeline/i })).toBeInTheDocument();

    expect(screen.getByText(/no diagnoses found/i)).toBeInTheDocument();
    expect(screen.getByText(/There are no notes to display for this patient/i)).toBeInTheDocument();
    expect(screen.getByText(/There are no medications to display for this patient/i)).toBeInTheDocument();
  });
});
