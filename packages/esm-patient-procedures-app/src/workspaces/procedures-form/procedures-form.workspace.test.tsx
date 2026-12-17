import React from 'react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  type FetchResponse,
  getDefaultsFromConfigSchema,
  OpenmrsDatePicker,
  openmrsFetch,
  showSnackbar,
  useConfig,
} from '@openmrs/esm-framework';
import type { PatientWorkspace2DefinitionProps } from '@openmrs/esm-patient-common-lib';
import { mockPatient } from 'tools';
import { mockProcedureTypes, mockProceduresResponse, searchedProcedure } from '__mocks__';
import { type ConfigObject, configSchema } from '../../config-schema';
import {
  saveProcedure,
  updateProcedure,
  useConceptSearch,
  useConceptSearchField,
  useProcedureTypes,
} from '../../procedures.resource';
import ProceduresFormWorkspace, { type ProceduresFormProps } from './procedures-form.workspace';
import type { Procedure } from '../../types';

vi.mock('../../procedures.resource', async () => ({
  ...(await vi.importActual('../../procedures.resource')),
  saveProcedure: vi.fn(),
  updateProcedure: vi.fn(),
  useConceptSearch: vi.fn(),
  useConceptSearchField: vi.fn(),
  useProcedureTypes: vi.fn(),
  useMutatePatientProcedures: vi.fn(() => vi.fn()),
  useProcedures: vi.fn(),
}));

const mockUseConfig = vi.mocked(useConfig<ConfigObject>);
const mockOpenmrsFetch = vi.mocked(openmrsFetch);
const mockSaveProcedure = vi.mocked(saveProcedure);
const mockUpdateProcedure = vi.mocked(updateProcedure);
const mockShowSnackbar = vi.mocked(showSnackbar);
const mockOpenmrsDatePicker = vi.mocked(OpenmrsDatePicker);
const mockUseConceptSearch = vi.mocked(useConceptSearch);
const mockUseConceptSearchField = vi.mocked(useConceptSearchField);
const mockUseProcedureTypes = vi.mocked(useProcedureTypes);

mockUseConfig.mockReturnValue({
  ...getDefaultsFromConfigSchema(configSchema),
  detailedViewPageSize: 10,
  procedureConceptUuid: '',
  procedureConceptSourceType: 'any',
  bodySiteConceptUuid: '',
  bodySiteConceptSourceType: 'any',
  statusConceptUuid: '',
  statusConceptSourceType: 'any',
  durationUnitConceptUuid: '',
  durationUnitConceptSourceType: 'any',
});

const defaultProps: PatientWorkspace2DefinitionProps<ProceduresFormProps, object> = {
  closeWorkspace: vi.fn(),
  groupProps: {
    showPatientBanner: 'tabletOnly',
    patientUuid: mockPatient.id,
    patient: mockPatient,
    activeVisit: null,
  },
  workspaceName: '',
  launchChildWorkspace: vi.fn(),
  workspaceProps: { formContext: 'creating' },
  windowProps: {},
  windowName: '',
  isRootWorkspace: false,
  showActionMenu: true,
};

const renderProceduresForm = () => {
  render(<ProceduresFormWorkspace {...defaultProps} />);
};

const fillRequiredFields = async (user: ReturnType<typeof userEvent.setup>) => {
  // The shared mockUseConceptSearch returns the same searchedProcedure mock
  // for every concept search field, so each "Appendectomy" option matches the
  // currently-typed-in field — only one results list is visible at a time.
  await user.type(screen.getByRole('searchbox', { name: /enter procedure/i }), 'App');
  await user.click(screen.getByRole('option', { name: /appendectomy/i }));

  await user.type(screen.getByRole('searchbox', { name: /enter body site/i }), 'Site');
  await user.click(screen.getByRole('option', { name: /appendectomy/i }));

  const statusGroup = screen.getByRole('group', { name: /^status/i });
  await user.click(within(statusGroup).getByRole('combobox'));
  await user.click(screen.getByRole('option', { name: /appendectomy/i }));

  const procedureTypeGroup = screen.getByRole('group', { name: /procedure type/i });
  await user.click(within(procedureTypeGroup).getByRole('combobox'));
  await user.click(screen.getByRole('option', { name: /surgery/i }));

  const startGroup = screen.getByRole('group', { name: /start date and time/i });
  await user.click(within(startGroup).getByLabelText(/^date$/i));
  await user.paste('2026-04-27');
};

const mockExistingProcedure: Procedure = {
  uuid: 'existing-proc-uuid',
  display: 'Appendectomy',
  patient: { uuid: mockPatient.id, display: 'Test Patient' },
  procedureType: { uuid: 'pt-uuid-1', name: 'Surgery' },
  procedureCoded: { uuid: 'proc-concept-uuid-1', display: 'Appendectomy' },
  procedureNonCoded: '',
  bodySite: { uuid: 'proc-concept-uuid-1', display: 'Appendectomy' },
  startDateTime: '2026-04-27T10:00:00.000+0000',
  estimatedStartDate: '',
  endDateTime: '',
  duration: null,
  durationUnit: { uuid: '', display: '' },
  status: { uuid: 'proc-concept-uuid-1', display: 'Appendectomy' },
  outcomeCoded: { uuid: '', display: '' },
  outcomeNonCoded: { uuid: '', display: '' },
  notes: 'Test clinical notes',
  formNamespaceAndPath: '',
  voided: false,
};

// The backend calculates startDateTime from estimatedStartDate and returns both
const mockProcedureWithEstimatedStart: Procedure = {
  ...mockExistingProcedure,
  startDateTime: '2020-03-01T00:00:00.000+0000',
  estimatedStartDate: '2020-03',
  endDateTime: '2020-06-15T00:00:00.000+0000',
};

const renderEditForm = (procedure = mockExistingProcedure) => {
  render(<ProceduresFormWorkspace {...defaultProps} workspaceProps={{ procedure, formContext: 'editing' }} />);
};

beforeEach(() => {
  mockUseProcedureTypes.mockReturnValue({ procedureTypes: mockProcedureTypes, isLoading: false });
  mockUseConceptSearch.mockReturnValue({ searchResults: [], isSearching: false, error: undefined });
  mockOpenmrsFetch.mockResolvedValue({ data: { results: [] } } as FetchResponse);
  mockUpdateProcedure.mockReset();
  // Re-implement with `invalid` prop (real API) so field-level error text is visible in tests.
  // The default framework mock uses `isInvalid`, which doesn't match what DateTimeField passes.
  // minDate/maxDate are exposed as data attributes so bound-checking tests can assert on them.
  mockOpenmrsDatePicker.mockImplementation(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ({ id, labelText, value, onChange, invalid, invalidText, minDate, maxDate }: any) => (
      <>
        <label htmlFor={id}>{labelText}</label>
        <input
          id={id}
          type="text"
          value={value ? new Date(value).toISOString().split('T')[0] : ''}
          data-min-date={minDate ? new Date(minDate).toISOString().split('T')[0] : ''}
          data-max-date={maxDate ? new Date(maxDate).toISOString().split('T')[0] : ''}
          onChange={(evt: React.ChangeEvent<HTMLInputElement>) => onChange?.(new Date(evt.target.value))}
        />
        {invalid && <span role="alert">{invalidText}</span>}
      </>
    ),
  );
  mockUseConceptSearchField.mockImplementation(() => {
    const [searchTerm, setSearchTerm] = React.useState('');
    const { searchResults, isSearching, error } = mockUseConceptSearch(searchTerm, { uuid: '', sourceType: 'any' });
    return {
      searchTerm,
      setSearchTerm,
      searchResults,
      isSearching,
      error,
      clear: () => setSearchTerm(''),
    };
  });
});

describe('ProceduresForm', () => {
  it('renders all form fields', () => {
    renderProceduresForm();

    expect(screen.getByRole('searchbox', { name: /enter procedure/i })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /procedure type/i })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /body site/i })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /start date and time/i })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /end date and time/i })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /^procedure duration$/i })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /^status/i })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /notes/i })).toBeInTheDocument();
  });

  it('renders Cancel and Save & close buttons', () => {
    renderProceduresForm();

    const cancelButton = screen.getByRole('button', { name: /cancel/i });
    const submitButton = screen.getByRole('button', { name: /save & close/i });
    expect(cancelButton).toBeInTheDocument();
    expect(cancelButton).toBeEnabled();
    expect(submitButton).toBeInTheDocument();
    expect(submitButton).toBeEnabled();
  });

  it('calls closeWorkspace when Cancel is clicked', async () => {
    const user = userEvent.setup();
    renderProceduresForm();

    await user.click(screen.getByRole('button', { name: /cancel/i }));
    expect(defaultProps.closeWorkspace).toHaveBeenCalledTimes(1);
  });

  it('shows a validation error when submitting without a procedure', async () => {
    const user = userEvent.setup();
    renderProceduresForm();

    await user.click(screen.getByRole('button', { name: /save & close/i }));

    expect(screen.getByText(/a procedure is required/i)).toBeInTheDocument();
  });

  it('renders search results as the user types in the procedure search box', async () => {
    const user = userEvent.setup();

    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });

    renderProceduresForm();

    await user.type(screen.getByRole('searchbox', { name: /enter procedure/i }), 'App');

    expect(screen.getByRole('option', { name: /appendectomy/i })).toBeInTheDocument();
  });

  it('shows a "No results" tile when a search yields no matches', async () => {
    const user = userEvent.setup();

    mockUseConceptSearch.mockReturnValue({ searchResults: [], isSearching: false, error: undefined });

    renderProceduresForm();

    await user.type(screen.getByRole('searchbox', { name: /enter procedure/i }), 'Xyz123');

    expect(screen.getByText(/no results for/i)).toBeInTheDocument();
  });

  it('shows a loading indicator while searching', async () => {
    const user = userEvent.setup();

    mockUseConceptSearch.mockReturnValue({ searchResults: [], isSearching: true, error: undefined });

    renderProceduresForm();

    await user.type(screen.getByRole('searchbox', { name: /enter procedure/i }), 'App');

    expect(screen.getByText(/searching/i)).toBeInTheDocument();
  });

  it('displays procedure types in the ComboBox', async () => {
    const user = userEvent.setup();
    renderProceduresForm();

    // The ComboBox input is within the "Procedure type" group
    const procedureTypeGroup = screen.getByRole('group', { name: /procedure type/i });
    const combobox = within(procedureTypeGroup).getByRole('combobox');
    expect(combobox).toBeInTheDocument();

    // Open the dropdown and expect items to appear
    await user.click(combobox);
    expect(screen.getByRole('option', { name: /surgery/i })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /endoscopy/i })).toBeInTheDocument();
  });

  it('shows a loading indicator for procedure types while loading', () => {
    mockUseProcedureTypes.mockReturnValue({ procedureTypes: [], isLoading: true });
    renderProceduresForm();

    expect(screen.getAllByText(/loading/i).length).toBeGreaterThan(0);
  });

  it('calls saveProcedure with the correct payload on submission', async () => {
    const user = userEvent.setup();

    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });
    mockSaveProcedure.mockResolvedValue({ status: 201 } as unknown as FetchResponse);

    renderProceduresForm();

    await fillRequiredFields(user);
    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await waitFor(() =>
      expect(mockSaveProcedure).toHaveBeenCalledWith({
        patient: mockPatient.id,
        procedureCoded: 'proc-concept-uuid-1',
        procedureType: 'pt-uuid-1',
        bodySite: 'proc-concept-uuid-1',
        startDateTime: expect.stringMatching(/^2026-04-27T/),
        endDateTime: null,
        status: 'proc-concept-uuid-1',
        notes: '',
        estimatedStartDate: null,
        duration: null,
        durationUnit: null,
      }),
    );
  });

  it('includes notes in the payload when provided', async () => {
    const user = userEvent.setup();

    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });
    mockSaveProcedure.mockResolvedValue({ status: 201 } as unknown as FetchResponse);

    renderProceduresForm();

    await fillRequiredFields(user);
    await user.type(screen.getByPlaceholderText(/enter notes/i), 'Some clinical notes');
    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await waitFor(() =>
      expect(mockSaveProcedure).toHaveBeenCalledWith(expect.objectContaining({ notes: 'Some clinical notes' })),
    );
  });

  it('includes the selected procedure type in the payload', async () => {
    const user = userEvent.setup();

    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });
    mockSaveProcedure.mockResolvedValue({ status: 201 } as unknown as FetchResponse);

    renderProceduresForm();

    await fillRequiredFields(user);
    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await waitFor(() =>
      expect(mockSaveProcedure).toHaveBeenCalledWith(expect.objectContaining({ procedureType: 'pt-uuid-1' })),
    );
  });

  it('closes the workspace after a successful save', async () => {
    const user = userEvent.setup();

    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });
    mockSaveProcedure.mockResolvedValue({ status: 201 } as unknown as FetchResponse);

    renderProceduresForm();

    await fillRequiredFields(user);
    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await waitFor(() => expect(defaultProps.closeWorkspace).toHaveBeenCalledWith({ discardUnsavedChanges: true }));
  });

  it('shows a success snackbar after successfully saving a procedure', async () => {
    const user = userEvent.setup();

    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });
    mockSaveProcedure.mockResolvedValue({ status: 201 } as unknown as FetchResponse);
    mockOpenmrsFetch.mockResolvedValue({ data: mockProceduresResponse } as FetchResponse);

    renderProceduresForm();

    await fillRequiredFields(user);
    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await waitFor(() => expect(mockShowSnackbar).toHaveBeenCalled());
    expect(mockShowSnackbar).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'success', title: 'Procedure saved' }),
    );
  });

  it('includes duration and duration unit in the payload when provided', async () => {
    const user = userEvent.setup();

    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });
    mockSaveProcedure.mockResolvedValue({ status: 201 } as unknown as FetchResponse);

    renderProceduresForm();

    await fillRequiredFields(user);

    const durationInput = screen.getByRole('spinbutton', { name: /^duration$/i });
    await user.type(durationInput, '30');

    const unitCombobox = screen.getByRole('combobox', { name: /duration unit/i });
    await user.click(unitCombobox);
    await user.click(screen.getByRole('option', { name: /appendectomy/i }));

    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await waitFor(() =>
      expect(mockSaveProcedure).toHaveBeenCalledWith(
        expect.objectContaining({ duration: 30, durationUnit: 'proc-concept-uuid-1' }),
      ),
    );
  });

  it('requires a duration unit when a duration value is entered', async () => {
    const user = userEvent.setup();

    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });

    renderProceduresForm();

    await user.type(screen.getByRole('searchbox', { name: /enter procedure/i }), 'App');
    await user.click(screen.getByRole('option', { name: /appendectomy/i }));

    const durationInput = screen.getByRole('spinbutton', { name: /^duration$/i });
    await user.type(durationInput, '5');

    await user.click(screen.getByRole('button', { name: /save & close/i }));

    expect(await screen.findByText(/duration unit is required/i)).toBeInTheDocument();
    expect(mockSaveProcedure).not.toHaveBeenCalled();
  });

  it('renders Carbon TimePicker inputs alongside the start and end date pickers', () => {
    renderProceduresForm();

    const startGroup = screen.getByRole('group', { name: /start date and time/i });
    expect(within(startGroup).getByLabelText(/^date$/i)).toBeInTheDocument();
    expect(within(startGroup).getByLabelText(/^time$/i)).toBeInTheDocument();
    expect(within(startGroup).getByLabelText(/am\/pm/i)).toBeInTheDocument();

    const endGroup = screen.getByRole('group', { name: /end date and time/i });
    expect(within(endGroup).getByLabelText(/^date$/i)).toBeInTheDocument();
    expect(within(endGroup).getByLabelText(/^time$/i)).toBeInTheDocument();
    expect(within(endGroup).getByLabelText(/am\/pm/i)).toBeInTheDocument();
  });

  it('disables the TimePicker and AM/PM select until a date is picked', async () => {
    const user = userEvent.setup();
    renderProceduresForm();

    const startGroup = screen.getByRole('group', { name: /start date and time/i });
    const startTimeInput = within(startGroup).getByLabelText(/^time$/i);
    const startMeridiemSelect = within(startGroup).getByLabelText(/am\/pm/i);
    expect(startTimeInput).toBeDisabled();
    expect(startMeridiemSelect).toBeDisabled();

    const startDateInput = within(startGroup).getByLabelText(/^date$/i);
    await user.click(startDateInput);
    await user.paste('2026-04-27');

    expect(startTimeInput).toBeEnabled();
    expect(startMeridiemSelect).toBeEnabled();
  });

  it('submits the combined date and time as an ISO datetime using the AM/PM selection', async () => {
    const user = userEvent.setup();

    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });
    mockSaveProcedure.mockResolvedValue({ status: 201 } as unknown as FetchResponse);

    renderProceduresForm();

    await user.type(screen.getByRole('searchbox', { name: /enter procedure/i }), 'App');
    await user.click(screen.getByRole('option', { name: /appendectomy/i }));
    await user.type(screen.getByRole('searchbox', { name: /enter body site/i }), 'Site');
    await user.click(screen.getByRole('option', { name: /appendectomy/i }));
    const statusGroup = screen.getByRole('group', { name: /^status/i });
    await user.click(within(statusGroup).getByRole('combobox'));
    await user.click(screen.getByRole('option', { name: /appendectomy/i }));

    const procedureTypeGroup = screen.getByRole('group', { name: /procedure type/i });
    await user.click(within(procedureTypeGroup).getByRole('combobox'));
    await user.click(screen.getByRole('option', { name: /surgery/i }));

    const startGroup = screen.getByRole('group', { name: /start date and time/i });
    await user.click(within(startGroup).getByLabelText(/^date$/i));
    await user.paste('2026-04-27');
    await user.type(within(startGroup).getByLabelText(/^time$/i), '02:30');
    await user.selectOptions(within(startGroup).getByLabelText(/am\/pm/i), 'PM');

    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await waitFor(() =>
      expect(mockSaveProcedure).toHaveBeenCalledWith(
        expect.objectContaining({
          startDateTime: expect.stringMatching(/^2026-04-27T14:30/),
        }),
      ),
    );
  });

  it('keeps morning hours unchanged when AM is the selected meridiem', async () => {
    const user = userEvent.setup();

    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });
    mockSaveProcedure.mockResolvedValue({ status: 201 } as unknown as FetchResponse);

    renderProceduresForm();

    await fillRequiredFields(user);

    const startGroup = screen.getByRole('group', { name: /start date and time/i });
    await user.type(within(startGroup).getByLabelText(/^time$/i), '09:15');

    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await waitFor(() =>
      expect(mockSaveProcedure).toHaveBeenCalledWith(
        expect.objectContaining({
          startDateTime: expect.stringMatching(/^2026-04-27T09:15/),
        }),
      ),
    );
  });

  it('shows an error notification when saving fails', async () => {
    const user = userEvent.setup();

    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });
    mockSaveProcedure.mockRejectedValue(new Error('Internal Server Error'));
    mockOpenmrsFetch.mockResolvedValue({ data: { results: [] } } as FetchResponse);

    renderProceduresForm();

    await fillRequiredFields(user);
    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await screen.findByText(/error saving procedure/i);
    expect(screen.getByText(/internal server error/i)).toBeInTheDocument();
  });

  it('clears exact start date and requires estimated date when toggled to unknown', async () => {
    const user = userEvent.setup();
    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });
    renderProceduresForm();

    await fillRequiredFields(user);

    const noSwitch = screen.getByRole('tab', { name: /^no$/i });
    await user.click(noSwitch);

    await user.click(screen.getByRole('button', { name: /save & close/i }));

    expect(screen.getByText(/start date is required/i)).toBeInTheDocument();

    await user.click(screen.getByRole('combobox', { name: /year/i }));
    await user.click(screen.getByRole('option', { name: '2023' }));

    expect(screen.queryByText(/start date is required/i)).not.toBeInTheDocument();
  });

  it('saves an estimated start date when "Is start date known?" is "No"', async () => {
    const user = userEvent.setup();
    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });
    mockSaveProcedure.mockResolvedValue({ status: 201 } as unknown as FetchResponse);
    renderProceduresForm();

    await user.type(screen.getByRole('searchbox', { name: /enter procedure/i }), 'App');
    await user.click(screen.getByRole('option', { name: /appendectomy/i }));
    await user.type(screen.getByRole('searchbox', { name: /enter body site/i }), 'Site');
    await user.click(screen.getByRole('option', { name: /appendectomy/i }));
    const statusGroup = screen.getByRole('group', { name: /^status/i });
    await user.click(within(statusGroup).getByRole('combobox'));
    await user.click(screen.getByRole('option', { name: /appendectomy/i }));
    const procedureTypeGroup = screen.getByRole('group', { name: /procedure type/i });
    await user.click(within(procedureTypeGroup).getByRole('combobox'));
    await user.click(screen.getByRole('option', { name: /surgery/i }));

    const known = screen.getByRole('group', { name: /is start date known/i });
    await user.click(within(known).getByRole('tab', { name: /^no$/i }));

    await user.click(screen.getByRole('combobox', { name: /year/i }));
    await user.click(screen.getByRole('option', { name: '2023' }));
    await user.click(screen.getByRole('combobox', { name: /month/i }));
    await user.click(screen.getByRole('option', { name: /may/i }));

    await user.click(screen.getByRole('button', { name: /save & close/i }));
    await waitFor(() =>
      expect(mockSaveProcedure).toHaveBeenCalledWith(
        expect.objectContaining({ startDateTime: undefined, estimatedStartDate: '2023-05' }),
      ),
    );
  });

  // ── Edit mode ─────────────────────────────────────────────────────────────

  it('pre-populates form fields from an existing procedure in edit mode', () => {
    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });
    renderEditForm();

    // Concept search fields show the procedure's coded values
    expect(screen.getAllByDisplayValue('Appendectomy').length).toBeGreaterThan(0);
    // Notes textarea is pre-populated
    expect(screen.getByDisplayValue('Test clinical notes')).toBeInTheDocument();
    // Procedure type ComboBox is pre-selected via initialSelectedItem (driven by defaultValues)
    const procedureTypeGroup = screen.getByRole('group', { name: /procedure type/i });
    expect(within(procedureTypeGroup).getByRole('combobox')).toHaveValue('Surgery');
  });

  it('calls updateProcedure instead of saveProcedure when editing an existing procedure', async () => {
    const user = userEvent.setup();
    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });
    mockUpdateProcedure.mockResolvedValue({ status: 200 } as unknown as FetchResponse);

    renderEditForm();

    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await waitFor(() =>
      expect(mockUpdateProcedure).toHaveBeenCalledWith(
        'existing-proc-uuid',
        expect.objectContaining({ patient: mockPatient.id, procedureCoded: 'proc-concept-uuid-1' }),
      ),
    );
    expect(mockSaveProcedure).not.toHaveBeenCalled();
  });

  it('shows a success snackbar after a successful edit', async () => {
    const user = userEvent.setup();
    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });
    mockUpdateProcedure.mockResolvedValue({ status: 200 } as unknown as FetchResponse);

    renderEditForm();

    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await waitFor(() => expect(mockShowSnackbar).toHaveBeenCalled());
    expect(mockShowSnackbar).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'success', title: 'Procedure updated' }),
    );
  });

  describe('when the procedure has an estimated start date', () => {
    const clearYear = (user: ReturnType<typeof userEvent.setup>) => {
      const estimatedStartGroup = screen.getByRole('group', { name: /estimated start date/i });
      return user.click(within(estimatedStartGroup).getAllByRole('button', { name: /clear selected item/i })[0]);
    };

    const changeYear = async (user: ReturnType<typeof userEvent.setup>, year: string) => {
      await clearYear(user);
      await user.click(screen.getByRole('combobox', { name: /year/i }));
      await user.click(screen.getByRole('option', { name: year }));
    };

    beforeEach(() => {
      mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });
      mockUpdateProcedure.mockResolvedValue({ status: 200 } as unknown as FetchResponse);
    });

    it('keeps the estimate when another field is edited', async () => {
      const user = userEvent.setup();
      renderEditForm(mockProcedureWithEstimatedStart);

      expect(screen.getByRole('combobox', { name: /year/i })).toHaveValue('2020');
      expect(screen.getByRole('combobox', { name: /month/i })).toHaveValue('March');

      await user.type(screen.getByDisplayValue('Test clinical notes'), ' updated');
      await user.click(screen.getByRole('button', { name: /save & close/i }));

      await waitFor(() =>
        expect(mockUpdateProcedure).toHaveBeenCalledWith(
          'existing-proc-uuid',
          expect.objectContaining({
            startDateTime: undefined,
            estimatedStartDate: '2020-03',
            notes: 'Test clinical notes updated',
          }),
        ),
      );
    });

    it('compares the end date with the start date from the backend while the estimate is unchanged', async () => {
      const user = userEvent.setup();
      // The tests run in UTC, where this end date is still in February
      renderEditForm({
        ...mockProcedureWithEstimatedStart,
        startDateTime: '2020-03-01T00:00:00.000+0530',
        endDateTime: '2020-03-01T00:30:00.000+0530',
      });

      await user.type(screen.getByDisplayValue('Test clinical notes'), ' updated');
      await user.click(screen.getByRole('button', { name: /save & close/i }));

      await waitFor(() =>
        expect(mockUpdateProcedure).toHaveBeenCalledWith(
          'existing-proc-uuid',
          expect.objectContaining({ estimatedStartDate: '2020-03', notes: 'Test clinical notes updated' }),
        ),
      );
    });

    it('requires a start date when the estimated year is cleared', async () => {
      const user = userEvent.setup();
      renderEditForm(mockProcedureWithEstimatedStart);

      await clearYear(user);
      await user.click(screen.getByRole('button', { name: /save & close/i }));

      expect(await screen.findByText(/start date is required/i)).toBeInTheDocument();
      expect(mockUpdateProcedure).not.toHaveBeenCalled();
    });

    it('accepts an end date that is after the new estimate but before the old one', async () => {
      const user = userEvent.setup();
      renderEditForm(mockProcedureWithEstimatedStart);

      await changeYear(user, '2018');
      const endDate = within(screen.getByRole('group', { name: /end date and time/i })).getByLabelText(/^date$/i);
      await user.tripleClick(endDate);
      await user.paste('2018-06-15');
      await user.click(screen.getByRole('button', { name: /save & close/i }));

      await waitFor(() =>
        expect(mockUpdateProcedure).toHaveBeenCalledWith(
          'existing-proc-uuid',
          expect.objectContaining({
            startDateTime: undefined,
            estimatedStartDate: '2018-03',
            endDateTime: expect.stringContaining('2018-06-15'),
          }),
        ),
      );
      expect(screen.queryByText(/end date must be on or after start date/i)).not.toBeInTheDocument();
    });

    it('blocks save when the new estimate is after the end date', async () => {
      const user = userEvent.setup();
      renderEditForm(mockProcedureWithEstimatedStart);

      await changeYear(user, '2022');
      await user.click(screen.getByRole('button', { name: /save & close/i }));

      expect(await screen.findByText(/end date must be on or after start date/i)).toBeInTheDocument();
      expect(mockUpdateProcedure).not.toHaveBeenCalled();
    });
  });

  // ── Missing required field validations ────────────────────────────────────

  it('shows "Body site is required" when submitting without a body site', async () => {
    const user = userEvent.setup();
    renderProceduresForm();

    await user.click(screen.getByRole('button', { name: /save & close/i }));

    expect(screen.getByText(/body site is required/i)).toBeInTheDocument();
  });

  it('shows "Procedure type is required" when submitting without a procedure type', async () => {
    const user = userEvent.setup();
    renderProceduresForm();

    await user.click(screen.getByRole('button', { name: /save & close/i }));

    expect(screen.getByText(/procedure type is required/i)).toBeInTheDocument();
  });

  it('shows "Status is required" when submitting without a status', async () => {
    const user = userEvent.setup();
    renderProceduresForm();

    await user.click(screen.getByRole('button', { name: /save & close/i }));

    expect(screen.getByText(/status is required/i)).toBeInTheDocument();
  });

  // ── End date validation ───────────────────────────────────────────────────

  it('blocks save when the end date is before the start date', async () => {
    const user = userEvent.setup();
    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });

    renderProceduresForm();

    await fillRequiredFields(user);

    const endGroup = screen.getByRole('group', { name: /end date and time/i });
    await user.click(within(endGroup).getByLabelText(/^date$/i));
    await user.paste('2026-04-26');

    await user.click(screen.getByRole('button', { name: /save & close/i }));

    // Zod refine blocks submission; saveProcedure must not be called
    expect(mockSaveProcedure).not.toHaveBeenCalled();
    expect(defaultProps.closeWorkspace).not.toHaveBeenCalled();
    // Error text is visible via the fixed OpenmrsDatePicker mock (uses `invalid` prop)
    expect(screen.getByText(/end date must be on or after start date/i)).toBeInTheDocument();
  });

  it('passes end date validation when end date is equal to the start date', async () => {
    const user = userEvent.setup();
    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });
    mockSaveProcedure.mockResolvedValue({ status: 201 } as unknown as FetchResponse);

    renderProceduresForm();

    await fillRequiredFields(user);

    const endGroup = screen.getByRole('group', { name: /end date and time/i });
    await user.click(within(endGroup).getByLabelText(/^date$/i));
    await user.paste('2026-04-27');

    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await waitFor(() => expect(mockSaveProcedure).toHaveBeenCalled());
    expect(screen.queryByText(/end date must be on or after start date/i)).not.toBeInTheDocument();
  });

  // ── Date picker min/max bounds ────────────────────────────────────────────

  it("constrains the start date picker's maxDate to today", () => {
    renderProceduresForm();

    const startGroup = screen.getByRole('group', { name: /start date and time/i });
    const startDateInput = within(startGroup).getByLabelText(/^date$/i);
    const today = new Date().toISOString().split('T')[0];

    expect(startDateInput).toHaveAttribute('data-max-date', today);
  });

  it("leaves the end date picker's minDate unset until a start date is picked", () => {
    renderProceduresForm();

    const endGroup = screen.getByRole('group', { name: /end date and time/i });
    const endDateInput = within(endGroup).getByLabelText(/^date$/i);

    expect(endDateInput).toHaveAttribute('data-min-date', '');
  });

  it("sets the end date picker's minDate to the chosen start date (same day allowed)", async () => {
    const user = userEvent.setup();
    renderProceduresForm();

    const startGroup = screen.getByRole('group', { name: /start date and time/i });
    await user.click(within(startGroup).getByLabelText(/^date$/i));
    await user.paste('2026-04-27');

    const endGroup = screen.getByRole('group', { name: /end date and time/i });
    const endDateInput = within(endGroup).getByLabelText(/^date$/i);
    expect(endDateInput).toHaveAttribute('data-min-date', '2026-04-27');
  });

  // ── Year-only estimated start date ────────────────────────────────────────

  it('submits estimatedStartDate as the year string only when no month is selected', async () => {
    const user = userEvent.setup();
    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });
    mockSaveProcedure.mockResolvedValue({ status: 201 } as unknown as FetchResponse);

    renderProceduresForm();

    await user.type(screen.getByRole('searchbox', { name: /enter procedure/i }), 'App');
    await user.click(screen.getByRole('option', { name: /appendectomy/i }));
    await user.type(screen.getByRole('searchbox', { name: /enter body site/i }), 'Site');
    await user.click(screen.getByRole('option', { name: /appendectomy/i }));
    const statusGroup = screen.getByRole('group', { name: /^status/i });
    await user.click(within(statusGroup).getByRole('combobox'));
    await user.click(screen.getByRole('option', { name: /appendectomy/i }));
    const procedureTypeGroup = screen.getByRole('group', { name: /procedure type/i });
    await user.click(within(procedureTypeGroup).getByRole('combobox'));
    await user.click(screen.getByRole('option', { name: /surgery/i }));

    const known = screen.getByRole('group', { name: /is start date known/i });
    await user.click(within(known).getByRole('tab', { name: /^no$/i }));

    await user.click(screen.getByRole('combobox', { name: /year/i }));
    await user.click(screen.getByRole('option', { name: '2023' }));
    // Intentionally leave month unselected

    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await waitFor(() =>
      expect(mockSaveProcedure).toHaveBeenCalledWith(expect.objectContaining({ estimatedStartDate: '2023' })),
    );
  });

  // ── Save button disabled state ─────────────────────────────────────────────

  it('disables the submit button and shows a loading indicator while saving', async () => {
    const user = userEvent.setup();
    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });
    mockSaveProcedure.mockReturnValue(new Promise(() => {}));

    renderProceduresForm();

    await fillRequiredFields(user);
    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await screen.findByText(/saving\.\.\./i);
    // 'Save & close' label replaced by loading indicator — button is in loading/disabled state
    expect(screen.queryByRole('button', { name: /save & close/i })).not.toBeInTheDocument();
  });

  it('re-enables the submit button after a save failure', async () => {
    const user = userEvent.setup();
    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });
    mockSaveProcedure.mockRejectedValue(new Error('Network Error'));

    renderProceduresForm();

    await fillRequiredFields(user);
    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await waitFor(() => expect(screen.getByRole('button', { name: /save & close/i })).toBeEnabled());
  });

  // ── End date/time in payload ──────────────────────────────────────────────

  it('includes end date and time in the save payload when provided', async () => {
    const user = userEvent.setup();
    mockUseConceptSearch.mockReturnValue({ searchResults: searchedProcedure, isSearching: false, error: undefined });
    mockSaveProcedure.mockResolvedValue({ status: 201 } as unknown as FetchResponse);

    renderProceduresForm();

    await fillRequiredFields(user);

    const endGroup = screen.getByRole('group', { name: /end date and time/i });
    await user.click(within(endGroup).getByLabelText(/^date$/i));
    await user.paste('2026-04-28');
    await user.type(within(endGroup).getByLabelText(/^time$/i), '03:00');
    await user.selectOptions(within(endGroup).getByLabelText(/am\/pm/i), 'PM');

    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await waitFor(() =>
      expect(mockSaveProcedure).toHaveBeenCalledWith(
        expect.objectContaining({
          endDateTime: expect.stringMatching(/^2026-04-28T15:00/),
        }),
      ),
    );
  });

  // ── Cancel does not trigger save ──────────────────────────────────────────

  it('does not call saveProcedure when Cancel is clicked', async () => {
    const user = userEvent.setup();
    renderProceduresForm();

    await user.click(screen.getByRole('button', { name: /cancel/i }));

    expect(mockSaveProcedure).not.toHaveBeenCalled();
  });

  // ── Form-level concept fetch errors ──────────────────────────────────────

  it('shows inline error messages when status and duration unit option fetches fail', () => {
    mockUseConceptSearch.mockReturnValue({
      searchResults: [],
      isSearching: false,
      error: new Error('Concept fetch failed'),
    });

    renderProceduresForm();

    expect(screen.getByText(/could not load status options/i)).toBeInTheDocument();
    expect(screen.getByText(/could not load duration unit options/i)).toBeInTheDocument();
  });

  it('still renders the status ComboBox alongside the error message when status options fail', () => {
    mockUseConceptSearch.mockReturnValue({ searchResults: [], isSearching: false, error: new Error('Network error') });

    renderProceduresForm();

    const statusGroup = screen.getByRole('group', { name: /^status/i });
    expect(within(statusGroup).getByRole('combobox')).toBeInTheDocument();
    expect(screen.getByText(/could not load status options/i)).toBeInTheDocument();
  });

  it('still renders the duration unit ComboBox alongside the error message when duration unit options fail', () => {
    mockUseConceptSearch.mockReturnValue({ searchResults: [], isSearching: false, error: new Error('Network error') });

    renderProceduresForm();

    expect(screen.getByRole('combobox', { name: /duration unit/i })).toBeInTheDocument();
    expect(screen.getByText(/could not load duration unit options/i)).toBeInTheDocument();
  });
});
