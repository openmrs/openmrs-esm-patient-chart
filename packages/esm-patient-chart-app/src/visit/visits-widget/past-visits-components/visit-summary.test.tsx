import React from 'react';
import { vi, describe, it, expect, beforeEach, type Mock } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, render, waitFor, within } from '@testing-library/react';
import {
  type AssignedExtension,
  ExtensionSlot,
  getConfig,
  getDefaultsFromConfigSchema,
  showModal,
  useAssignedExtensions,
  useConfig,
  userHasAccess,
} from '@openmrs/esm-framework';
import { usePatientChartStore } from '@openmrs/esm-patient-common-lib';
import { type ChartConfig, esmPatientChartSchema } from '../../../config-schema';
import { jsonSchemaResourceName, moduleName } from '../../../constants';
import { mockPatient, renderWithSwr } from 'tools';
import {
  mockEncounterTypes,
  mockFhirPatient,
  visitOverviewDetailMockData,
  visitOverviewDetailMockDataNotEmpty,
} from '__mocks__';
import MedicationSummary from './medications-summary.component';
import NotesSummary from './notes-summary.component';
import TestsSummary from './tests-summary.component';
import VisitCompletedFormsTable from './encounters-table/visit-completed-forms-table.component';
import VisitTimeline from '../single-visit-details/visit-timeline/visit-timeline.component';
import VisitSummary from './visit-summary.component';

const mockExtensionSlot = ExtensionSlot as Mock;
const mockUseAssignedExtensions = vi.mocked(useAssignedExtensions);
const mockGetConfig = vi.mocked(getConfig);
const mockUseConfig = vi.mocked(useConfig<ChartConfig>);
const mockUserHasAccess = vi.mocked(userHasAccess);
const mockUsePatientChartStore = vi.mocked(usePatientChartStore);
const mockShowModal = vi.mocked(showModal);
const mockVisit = visitOverviewDetailMockData.data.results[0];

const mockDeleteEncounter = vi.fn();

const panelComponents: Record<string, React.ComponentType<any>> = {
  'visit-summary-timeline-panel': VisitTimeline,
  'visit-summary-notes-panel': NotesSummary,
  'visit-summary-tests-panel': TestsSummary,
  'visit-summary-medications-panel': MedicationSummary,
  'visit-summary-completed-forms-panel': VisitCompletedFormsTable,
};

function makePanelExtension(name: string, title: string, extModuleName = moduleName): AssignedExtension {
  return {
    id: name,
    name,
    moduleName: extModuleName,
    meta: { title },
    config: {},
  } as unknown as AssignedExtension;
}

const defaultPanelExtensions: Array<AssignedExtension> = [
  makePanelExtension('visit-summary-timeline-panel', 'Timeline'),
  makePanelExtension('visit-summary-notes-panel', 'Notes'),
  makePanelExtension('visit-summary-tests-panel', 'Tests'),
  makePanelExtension('visit-summary-medications-panel', 'Medications'),
  makePanelExtension('visit-summary-completed-forms-panel', 'Completed forms'),
];

function setupPanelExtensions(extensions: Array<AssignedExtension> = defaultPanelExtensions) {
  mockUseAssignedExtensions.mockReturnValue(extensions);
  mockExtensionSlot.mockImplementation(({ name, select, children }) => {
    if (name === 'visit-summary-panels') {
      const selected = select ? select(extensions) : extensions;
      const state = React.isValidElement(children) ? (children.props as { state?: Record<string, unknown> }).state : {};
      return (
        <>
          {selected.map((ext: AssignedExtension) => {
            const PanelComponent = panelComponents[ext.name];
            return PanelComponent ? (
              <PanelComponent key={ext.id} {...state} />
            ) : (
              <div key={ext.id} data-testid={`ext-${ext.id}`}>
                {ext.name}
              </div>
            );
          })}
        </>
      );
    }

    return name;
  });
}

// Without this the encounters table stays in its loading state and renders a skeleton instead of rows
vi.mock('./encounters-table/encounters-table.resource', async () => ({
  ...((await vi.importActual('./encounters-table/encounters-table.resource')) as object),
  useEncounterTypes: () => ({ data: mockEncounterTypes, isLoading: false }),
  deleteEncounter: (...args: Array<unknown>) => mockDeleteEncounter(...args),
}));

vi.mock('@openmrs/esm-patient-common-lib', async () => ({
  ...((await vi.importActual('@openmrs/esm-patient-common-lib')) as object),
  usePatientChartStore: vi.fn(),
}));

beforeEach(() => {
  setupPanelExtensions();
  mockUsePatientChartStore.mockReturnValue({
    patientUuid: mockPatient.id,
    patient: mockFhirPatient,
    activeVisit: null,
    setPatient: vi.fn(),
    setActiveVisit: vi.fn(),
  } as any);
});

describe('VisitSummary', () => {
  beforeEach(() => {
    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(esmPatientChartSchema),
      notesConceptUuids: ['162169AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', 'some-uuid2'],
      visitDiagnosisConceptUuid: '159947AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    });
  });

  it('should display empty state for notes, test and medication summary', async () => {
    const user = userEvent.setup();
    mockGetConfig.mockResolvedValue({ htmlFormEntryForms: [] });

    render(<VisitSummary patientUuid={mockPatient.id} visit={mockVisit} />);

    expect(screen.getByText(/^Diagnoses$/i)).toBeInTheDocument();
    expect(screen.getByText(/^No diagnoses found$/)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Medication/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Tests/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Notes/i })).toBeInTheDocument();

    //should display notes tab panel
    const notesTab = screen.getByRole('tab', { name: /Notes/i });

    await user.click(notesTab);

    expect(screen.getByText(/^There are no notes to display for this patient$/)).toBeInTheDocument();

    // should display medication panel
    const medicationTab = screen.getByRole('tab', { name: /Medication/i });

    await user.click(medicationTab);

    expect(screen.getByText(/^There are no medications to display for this patient$/)).toBeInTheDocument();

    // should display tests panel with test panel extension
    const testsTab = screen.getByRole('tab', { name: /Tests/i });

    await user.click(testsTab);

    expect(screen.getByText(/test-results-filtered-overview/)).toBeInTheDocument();
  });

  it('renders diagnoses tags when there are diagnoses', () => {
    const mockVisit = visitOverviewDetailMockDataNotEmpty.data.results[0];

    render(<VisitSummary patientUuid={mockPatient.id} visit={mockVisit} />);

    const malariaTag = screen.getByText(/^malaria, confirmed$/i);
    const hivTag = screen.getByText(/human immunodeficiency virus \(hiv\)/i);

    expect(screen.getByText(/^diagnoses$/i)).toBeInTheDocument();
    expect(malariaTag).toBeInTheDocument();
    expect(hivTag).toBeInTheDocument();
  });

  it('marks provisional diagnoses with a leading question mark', () => {
    const visit = visitOverviewDetailMockDataNotEmpty.data.results[0];
    const visitWithCertainty = {
      ...visit,
      encounters: visit.encounters.map((encounter) =>
        encounter.diagnoses
          ? {
              ...encounter,
              diagnoses: encounter.diagnoses.map((diagnosis) => ({
                ...diagnosis,
                certainty: diagnosis.rank === 1 ? 'CONFIRMED' : 'PROVISIONAL',
              })),
            }
          : encounter,
      ),
    };

    render(<VisitSummary patientUuid={mockPatient.id} visit={visitWithCertainty} />);

    expect(screen.getByText(/^malaria, confirmed$/i)).toBeInTheDocument();
    expect(screen.getByText(/^\? human immunodeficiency virus \(hiv\) disease$/i)).toBeInTheDocument();
  });

  it('should display notes, tests and medication summary', async () => {
    const user = userEvent.setup();

    const mockVisit = visitOverviewDetailMockDataNotEmpty.data.results[0];

    render(<VisitSummary patientUuid={mockPatient.id} visit={mockVisit} />);

    expect(screen.getByText(/^Diagnoses$/i)).toBeInTheDocument();
    expect(screen.getByText(/^Malaria, confirmed$/)).toBeInTheDocument();
    expect(screen.getByText(/HUMAN IMMUNODEFICIENCY VIRUS/i)).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Medication/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Tests/i })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Notes/i })).toBeInTheDocument();

    //should display notes tab panel
    const notesTab = screen.getByRole('tab', { name: /Notes/i });
    await user.click(notesTab);

    expect(screen.getAllByText(/Dr James Cook/i)[0]).toBeInTheDocument();
    expect(screen.getAllByText(/Admin/i)[0]).toBeInTheDocument();
    expect(screen.getByText(/^Patient seems very unwell$/i)).toBeInTheDocument();

    // should display medication panel
    const medicationTab = screen.getByRole('tab', { name: /Medication/i });
    await user.click(medicationTab);

    // should display tests panel with test panel extension
    const testsTab = screen.getByRole('tab', { name: /Tests/i });
    await user.click(testsTab);

    expect(screen.getByText(/test-results-filtered-overview/)).toBeInTheDocument();
  });

  it('supports reordering, removing, and adding tabs via the visit-summary-panels slot', async () => {
    const user = userEvent.setup();
    const customExtensions = [
      makePanelExtension('visit-summary-medications-panel', 'Medications'),
      makePanelExtension('visit-summary-bills-panel', 'Bills', '@openmrs/esm-billing-app'),
      makePanelExtension('visit-summary-notes-panel', 'Notes'),
    ];
    setupPanelExtensions(customExtensions);

    const visitWithData = visitOverviewDetailMockDataNotEmpty.data.results[0];
    render(<VisitSummary patientUuid={mockPatient.id} visit={visitWithData} />);

    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.textContent)).toEqual(['Medications', 'Bills', 'Notes']);
    expect(screen.queryByRole('tab', { name: /Timeline/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Tests/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Completed forms/i })).not.toBeInTheDocument();

    // Switch to the custom Bills tab and verify only its panel is visible
    await user.click(screen.getByRole('tab', { name: /Bills/i }));
    expect(screen.getByTestId('ext-visit-summary-bills-panel')).toBeVisible();
    expect(screen.queryByText(/^Patient seems very unwell$/i)).not.toBeVisible();

    // Switch to Notes and verify the Notes panel becomes visible
    await user.click(screen.getByRole('tab', { name: /Notes/i }));
    expect(screen.getByText(/^Patient seems very unwell$/i)).toBeVisible();
    expect(screen.getByTestId('ext-visit-summary-bills-panel')).not.toBeVisible();
  });

  it('disables empty built-in tabs when disableEmptyTabs is enabled', () => {
    setupPanelExtensions([...defaultPanelExtensions, makePanelExtension('visit-summary-bills-panel', 'Bills')]);
    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(esmPatientChartSchema),
      disableEmptyTabs: true,
    });

    const emptyVisit = { ...mockVisit, encounters: [] };
    render(<VisitSummary patientUuid={mockPatient.id} visit={emptyVisit} />);

    expect(screen.getByRole('tab', { name: /Timeline/i })).toBeEnabled();
    expect(screen.getByRole('tab', { name: /Bills/i })).toBeEnabled();
    expect(screen.getByRole('tab', { name: /Notes/i })).toBeDisabled();
    expect(screen.getByRole('tab', { name: /Tests/i })).toBeDisabled();
    expect(screen.getByRole('tab', { name: /Medications/i })).toBeDisabled();
    expect(screen.getByRole('tab', { name: /Completed forms/i })).toBeDisabled();
  });
});

describe('VisitSummary encounter editing', () => {
  const mockVisitWithEncounters = visitOverviewDetailMockDataNotEmpty.data.results[0];
  const [mockAdmissionEncounter, mockVisitNoteEncounter] = mockVisitWithEncounters.encounters;

  beforeEach(() => {
    mockUseConfig.mockReturnValue(getDefaultsFromConfigSchema(esmPatientChartSchema));
    mockUserHasAccess.mockReturnValue(true);
  });

  it('passes onEditEncounter down to the timeline', async () => {
    const user = userEvent.setup();
    const onEditEncounter = vi.fn();
    // The timeline offers one actions menu per encounter, so keep the visit to the one being edited
    const visitWithVisitNoteOnly = { ...mockVisitWithEncounters, encounters: [mockVisitNoteEncounter] };

    renderWithSwr(
      <VisitSummary patientUuid={mockPatient.id} visit={visitWithVisitNoteOnly} onEditEncounter={onEditEncounter} />,
    );

    // The timeline is the tab the visit summary opens on
    await user.click(screen.getByRole('button', { name: /encounter table actions menu/i }));

    const actionsMenu = screen.getByRole('menu', { hidden: true });
    const editItem = within(actionsMenu)
      .getAllByRole('menuitem', { hidden: true })
      .find((menuItem) => /edit this encounter/i.test(menuItem.textContent));
    await user.click(editItem);

    expect(onEditEncounter).toHaveBeenCalledTimes(1);
    expect(onEditEncounter).toHaveBeenCalledWith(expect.objectContaining({ uuid: mockVisitNoteEncounter.uuid }), true);
  });

  it('passes onEditEncounter down to the completed forms tab', async () => {
    const user = userEvent.setup();
    const onEditEncounter = vi.fn();
    const mockCompletedFormEncounter = {
      ...mockAdmissionEncounter,
      uuid: 'enc-with-schema',
      form: {
        uuid: 'form-with-schema',
        display: 'POC Consent Form',
        resources: [{ uuid: 'r1', name: jsonSchemaResourceName, valueReference: '{}' }],
      },
    };
    const visitWithCompletedForm = {
      ...mockVisitWithEncounters,
      encounters: [...mockVisitWithEncounters.encounters, mockCompletedFormEncounter],
    };

    renderWithSwr(
      <VisitSummary patientUuid={mockPatient.id} visit={visitWithCompletedForm} onEditEncounter={onEditEncounter} />,
    );

    await user.click(screen.getByRole('tab', { name: /completed forms/i }));
    await clickEditEncounter(/poc consent form/i);

    expect(onEditEncounter).toHaveBeenCalledTimes(1);
    expect(onEditEncounter).toHaveBeenCalledWith(expect.objectContaining(mockCompletedFormEncounter), false);
  });
});

describe('VisitSummary encounter deletion', () => {
  const mockVisitWithEncounters = visitOverviewDetailMockDataNotEmpty.data.results[0];
  const [mockAdmissionEncounter, mockVisitNoteEncounter] = mockVisitWithEncounters.encounters;

  beforeEach(() => {
    mockUseConfig.mockReturnValue(getDefaultsFromConfigSchema(esmPatientChartSchema));
    mockUserHasAccess.mockReturnValue(true);
    mockDeleteEncounter.mockResolvedValue({});
    // confirmAndDeleteEncounter calls the disposer showModal hands back.
    mockShowModal.mockReturnValue(vi.fn());
    mockUsePatientChartStore.mockReturnValue({
      patientUuid: mockPatient.id,
      patient: mockFhirPatient,
      activeVisit: null,
      setPatient: vi.fn(),
      setActiveVisit: vi.fn(),
    } as any);
  });

  it('deletes an encounter from the timeline', async () => {
    const user = userEvent.setup();
    // The timeline offers one actions menu per encounter, so keep the visit to the one being deleted
    const visitWithVisitNoteOnly = { ...mockVisitWithEncounters, encounters: [mockVisitNoteEncounter] };

    renderWithSwr(<VisitSummary patientUuid={mockPatient.id} visit={visitWithVisitNoteOnly} />);

    // The timeline is the tab the visit summary opens on
    await user.click(screen.getByRole('button', { name: /encounter table actions menu/i }));

    const actionsMenu = screen.getByRole('menu', { hidden: true });
    const deleteItem = within(actionsMenu)
      .getAllByRole('menuitem', { hidden: true })
      .find((menuItem) => /delete this encounter/i.test(menuItem.textContent));
    await user.click(deleteItem);
    confirmDeletion();

    await waitFor(() => expect(mockDeleteEncounter).toHaveBeenCalledTimes(1));
  });

  it('deletes an encounter from the completed forms tab', async () => {
    const user = userEvent.setup();
    const mockCompletedFormEncounter = {
      ...mockAdmissionEncounter,
      uuid: 'enc-with-schema',
      form: {
        uuid: 'form-with-schema',
        display: 'POC Consent Form',
        resources: [{ uuid: 'r1', name: jsonSchemaResourceName, valueReference: '{}' }],
      },
    };
    const visitWithCompletedForm = {
      ...mockVisitWithEncounters,
      encounters: [...mockVisitWithEncounters.encounters, mockCompletedFormEncounter],
    };

    renderWithSwr(<VisitSummary patientUuid={mockPatient.id} visit={visitWithCompletedForm} />);

    await user.click(screen.getByRole('tab', { name: /completed forms/i }));
    await clickDeleteEncounter(/poc consent form/i);
    confirmDeletion();

    await waitFor(() => expect(mockDeleteEncounter).toHaveBeenCalledTimes(1));
  });
});

async function clickDeleteEncounter(rowName: RegExp) {
  const user = userEvent.setup();
  const row = screen.getByRole('row', { name: rowName });
  await user.click(within(row).getByRole('button', { name: /expand current row/i }));
  await user.click(screen.getByRole('button', { name: /danger\s*Delete this encounter/i }));
}

function confirmDeletion() {
  const [, modalProps] = mockShowModal.mock.calls[0];
  (modalProps as { onConfirmation: () => void }).onConfirmation();
}

async function clickEditEncounter(rowName: RegExp) {
  const user = userEvent.setup();
  const row = screen.getByRole('row', { name: rowName });
  await user.click(within(row).getByRole('button', { name: /expand current row/i }));
  await user.click(screen.getByRole('button', { name: /edit this encounter/i }));
}
