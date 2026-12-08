/** @vitest-environment jsdom */
import React from 'react';
import { vi, describe, it, expect } from 'vitest';
import dayjs from 'dayjs';
import userEvent from '@testing-library/user-event';
import { render, screen, waitFor } from '@testing-library/react';
import { useTranslation } from 'react-i18next';
import {
  type FetchResponse,
  OpenmrsFetchError,
  openmrsFetch,
  showSnackbar,
  useLayoutType,
} from '@openmrs/esm-framework';
import { mockFhirConditionsResponse, searchedCondition } from '__mocks__';
import { getByTextWithMarkup, mockPatient } from 'tools';
import { createCondition, updateCondition, useConditions, useConditionsSearch } from './conditions.resource';
import ConditionsForm, { type ConditionFormProps } from './conditions-form.workspace';
import { type PatientWorkspace2DefinitionProps } from '@openmrs/esm-patient-common-lib';

import utc from 'dayjs/plugin/utc';
dayjs.extend(utc);

const defaultProps: PatientWorkspace2DefinitionProps<ConditionFormProps, object> = {
  closeWorkspace: vi.fn(),
  groupProps: {
    showPatientBanner: 'tabletOnly',
    patientUuid: mockPatient.id,
    patient: mockPatient,
    activeVisit: null,
  },
  workspaceName: '',
  launchChildWorkspace: vi.fn(),
  workspaceProps: {
    condition: null,
    formContext: 'creating' as 'creating' | 'editing',
  },
  windowProps: {},
  windowName: '',
  isRootWorkspace: false,
  showActionMenu: true,
};

function renderConditionsForm(workspaceProps?: ConditionFormProps) {
  const props = {
    ...defaultProps,
    workspaceProps: {
      ...defaultProps.workspaceProps,
      ...workspaceProps,
    },
  };
  render(<ConditionsForm {...props} />);
}

const mockCreateCondition = vi.mocked(createCondition);
const mockUpdateCondition = vi.mocked(updateCondition);
const mockUseConditionsSearch = vi.mocked(useConditionsSearch);
const mockUseConditions = vi.mocked(useConditions);
const mockShowSnackbar = vi.mocked(showSnackbar);
const mockOpenmrsFetch = vi.mocked(openmrsFetch);

vi.mock('./conditions.resource', async () => ({
  ...((await vi.importActual('./conditions.resource')) as object),
  createCondition: vi.fn(),
  updateCondition: vi.fn(),
  useConditions: vi.fn(),
  useConditionsSearch: vi.fn(),
}));

mockOpenmrsFetch.mockResolvedValue({ data: [] } as FetchResponse);
mockUseConditions.mockReturnValue({
  conditions: [],
  error: null,
  isLoading: false,
  isValidating: false,
  mutate: vi.fn().mockResolvedValue(undefined),
});
mockUseConditionsSearch.mockReturnValue({
  searchResults: [],
  error: null,
  isSearching: false,
});

mockCreateCondition.mockResolvedValue({ status: 201, body: 'Condition created' } as unknown as FetchResponse);

// The condition the update tests edit
const conditionToEdit = {
  clinicalStatus: 'Active',
  conceptId: '117399AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  display: 'Hypertension',
  abatementDateTime: undefined,
  onsetDateTime: '2020-08-19T00:00:00+00:00',
  recordedDate: '2020-08-19T18:34:48+00:00',
  id: 'f4ee2cfe-3880-4ea2-a5a6-82aa8a0f6389',
};

// The error openmrsFetch throws when the FHIR module rejects a save because the user lacks a privilege
function fhirPrivilegeError(url: string) {
  return new OpenmrsFetchError(
    url,
    new Response(null, { status: 500, statusText: 'Internal Server Error' }),
    {
      resourceType: 'OperationOutcome',
      issue: [
        {
          severity: 'error',
          code: 'processing',
          diagnostics:
            'HAPI-0389: Failed to call access method: org.openmrs.api.APIAuthenticationException: Privileges required: Edit Conditions',
        },
      ],
    },
    new Error(),
  );
}

describe('Conditions form', () => {
  it('renders the conditions form with all the relevant fields and values', () => {
    renderConditionsForm();

    expect(screen.getByRole('group', { name: /condition/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/onset date/i)).toBeInTheDocument();
    expect(screen.getByRole('group', { name: /clinical status/i })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: /enter condition/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /clear search input/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/^active/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^active/i)).toBeChecked();
    expect(screen.getByLabelText(/inactive/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/inactive/i)).not.toBeChecked();
    expect(screen.getByRole('textbox', { name: /note/i })).toBeInTheDocument();

    const cancelButton = screen.getByRole('button', { name: /Cancel/i });
    const submitButton = screen.getByRole('button', { name: /Save & close/i });
    expect(cancelButton).toBeInTheDocument();
    expect(cancelButton).toBeEnabled();
    expect(submitButton).toBeInTheDocument();
  });

  it('closes the form and the workspace when the cancel button is clicked', async () => {
    const user = userEvent.setup();
    renderConditionsForm();

    const cancelButton = screen.getByRole('button', { name: /cancel/i });
    await user.click(cancelButton);
    expect(defaultProps.closeWorkspace).toHaveBeenCalledTimes(1);
  });

  it('setting the status of a condition to "inactive" reveals the end date input field', async () => {
    const user = userEvent.setup();
    renderConditionsForm();

    // TODO: use better selector
    await user.click(screen.getByLabelText(/^active/i));
    expect(screen.queryByLabelText('End date')).not.toBeInTheDocument();

    await user.click(screen.getByLabelText(/inactive/i));
    expect(screen.getByLabelText('End date')).toBeInTheDocument();
  });

  it('renders a list of matching conditions when the user types a query into the searchbox', async () => {
    const user = userEvent.setup();
    renderConditionsForm();

    const conditionSearchInput = screen.getByRole('searchbox', { name: /enter condition/i });
    expect(screen.queryByRole('button', { name: /Headache/i })).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue('Headache')).not.toBeInTheDocument();

    await user.type(conditionSearchInput, 'Headache');
    expect(screen.getByDisplayValue(/headache/i)).toBeInTheDocument();
  });

  it('renders an error message when there are no conditions that match the search query', async () => {
    const user = userEvent.setup();
    renderConditionsForm();

    const conditionSearchInput = screen.getByRole('searchbox', { name: /enter condition/i });
    expect(screen.queryByRole('button', { name: /Post-acute sequelae of COVID-19/i })).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue(/Post-acute sequelae of COVID-19/i)).not.toBeInTheDocument();

    await user.type(conditionSearchInput, 'Post-acute sequelae of COVID-19');
    expect(getByTextWithMarkup('No results for "Post-acute sequelae of COVID-19"')).toBeInTheDocument();
  });

  it('renders a success notification upon successfully recording a condition', async () => {
    const user = userEvent.setup();

    mockUseConditionsSearch.mockReturnValue({
      searchResults: searchedCondition,
      error: null,
      isSearching: false,
    });
    mockOpenmrsFetch.mockResolvedValue({
      data: mockFhirConditionsResponse,
      mutate: Promise.resolve(undefined),
    } as unknown as FetchResponse);

    renderConditionsForm();

    const cancelButton = screen.getByRole('button', { name: /cancel/i });
    const submitButton = screen.getByRole('button', { name: /save & close/i });
    const activeStatusInput = screen.getByRole('radio', { name: 'Active' });
    const conditionSearchInput = screen.getByRole('searchbox', { name: /enter condition/i });

    const onsetDateInput = screen.getByRole('textbox', { name: /onset date/i });
    expect(onsetDateInput).toBeInTheDocument();

    expect(cancelButton).toBeEnabled();

    await user.type(conditionSearchInput, 'Headache');
    await user.click(screen.getByRole('button', { name: /headache/i }));
    await user.click(activeStatusInput);
    await user.click(onsetDateInput);
    await user.paste('2020-05-05');
    expect(onsetDateInput).toHaveDisplayValue(/05\/05\/2020/i);
    expect(submitButton).toBeEnabled();
    await user.click(submitButton);

    await waitFor(() => {
      expect(mockShowSnackbar).toHaveBeenCalled();
    });
    expect(mockShowSnackbar).toHaveBeenCalledWith({
      kind: 'success',
      subtitle: 'It is now visible on the Conditions page',
      title: 'Condition saved',
    });
  });

  it("renders the server's reason when recording a condition fails", async () => {
    const user = userEvent.setup();
    // The form logs the failed save with console.error; silence it so the expected error doesn't clutter the test output
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = fhirPrivilegeError('http://localhost/openmrs/ws/fhir2/R4/Condition?_summary=data');

    mockUseConditionsSearch.mockReturnValue({
      searchResults: searchedCondition,
      error: null,
      isSearching: false,
    });
    mockCreateCondition.mockRejectedValueOnce(error);

    renderConditionsForm();

    await user.type(screen.getByRole('searchbox', { name: /enter condition/i }), 'Headache');
    await user.click(screen.getByRole('button', { name: /headache/i }));
    await user.click(screen.getByRole('button', { name: /save & close/i }));

    expect(await screen.findByText('Error creating condition')).toBeInTheDocument();
    expect(screen.getByText('Privileges required: Edit Conditions')).toBeInTheDocument();

    consoleSpy.mockRestore();
  });

  it('renders the fallback message when recording a condition fails without a usable server reason', async () => {
    const user = userEvent.setup();
    // The form logs the failed save with console.error; silence it so the expected error doesn't clutter the test output
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    mockUseConditionsSearch.mockReturnValue({
      searchResults: searchedCondition,
      error: null,
      isSearching: false,
    });
    mockCreateCondition.mockRejectedValueOnce(
      new OpenmrsFetchError(
        'http://localhost/openmrs/ws/fhir2/R4/Condition',
        new Response(null, { status: 401, statusText: 'Unauthorized' }),
        '<!doctype html><html><head><title>HTTP Status 401 – Unauthorized</title></head></html>',
        new Error(),
      ),
    );

    renderConditionsForm();

    await user.type(screen.getByRole('searchbox', { name: /enter condition/i }), 'Headache');
    await user.click(screen.getByRole('button', { name: /headache/i }));
    await user.click(screen.getByRole('button', { name: /save & close/i }));

    expect(await screen.findByText('Error creating condition')).toBeInTheDocument();
    expect(
      screen.getByText(
        'The condition could not be saved. Please try again, or contact your system administrator if the problem continues.',
      ),
    ).toBeInTheDocument();

    consoleSpy.mockRestore();
  });

  it('renders the fallback message when recording a condition fails without reaching the server', async () => {
    const user = userEvent.setup();
    // The form logs the failed save with console.error; silence it so the expected error doesn't clutter the test output
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    mockUseConditionsSearch.mockReturnValue({
      searchResults: searchedCondition,
      error: null,
      isSearching: false,
    });
    mockCreateCondition.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    renderConditionsForm();

    await user.type(screen.getByRole('searchbox', { name: /enter condition/i }), 'Headache');
    await user.click(screen.getByRole('button', { name: /headache/i }));
    await user.click(screen.getByRole('button', { name: /save & close/i }));

    expect(await screen.findByText('Error creating condition')).toBeInTheDocument();
    expect(
      screen.getByText(
        'The condition could not be saved. Please try again, or contact your system administrator if the problem continues.',
      ),
    ).toBeInTheDocument();

    consoleSpy.mockRestore();
  });

  it("renders the server's reason when updating a condition fails", async () => {
    const user = userEvent.setup();
    // The form logs the failed save with console.error; silence it so the expected error doesn't clutter the test output
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const error = fhirPrivilegeError(
      `http://localhost/openmrs/ws/fhir2/R4/Condition/${conditionToEdit.id}?_summary=data`,
    );
    mockUpdateCondition.mockRejectedValueOnce(error);

    renderConditionsForm({ condition: conditionToEdit, formContext: 'editing' });

    await user.click(screen.getByLabelText(/inactive/i));
    await user.click(screen.getByRole('button', { name: /save & close/i }));

    expect(await screen.findByText('Error updating condition')).toBeInTheDocument();
    expect(screen.getByText('Privileges required: Edit Conditions')).toBeInTheDocument();

    consoleSpy.mockRestore();
  });

  it('renders the fallback message when updating a condition fails without a usable server reason', async () => {
    const user = userEvent.setup();
    // The form logs the failed save with console.error; silence it so the expected error doesn't clutter the test output
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    mockUpdateCondition.mockRejectedValueOnce(
      new OpenmrsFetchError(
        `http://localhost/openmrs/ws/fhir2/R4/Condition/${conditionToEdit.id}?_summary=data`,
        new Response(null, { status: 401, statusText: 'Unauthorized' }),
        '<!doctype html><html><head><title>HTTP Status 401 – Unauthorized</title></head></html>',
        new Error(),
      ),
    );

    renderConditionsForm({ condition: conditionToEdit, formContext: 'editing' });

    await user.click(screen.getByLabelText(/inactive/i));
    await user.click(screen.getByRole('button', { name: /save & close/i }));

    expect(await screen.findByText('Error updating condition')).toBeInTheDocument();
    expect(
      screen.getByText(
        'The condition could not be saved. Please try again, or contact your system administrator if the problem continues.',
      ),
    ).toBeInTheDocument();

    consoleSpy.mockRestore();
  });

  it('renders the fallback message when updating a condition fails without reaching the server', async () => {
    const user = userEvent.setup();
    // The form logs the failed save with console.error; silence it so the expected error doesn't clutter the test output
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    mockUpdateCondition.mockRejectedValueOnce(new TypeError('Failed to fetch'));

    renderConditionsForm({ condition: conditionToEdit, formContext: 'editing' });

    await user.click(screen.getByLabelText(/inactive/i));
    await user.click(screen.getByRole('button', { name: /save & close/i }));

    expect(await screen.findByText('Error updating condition')).toBeInTheDocument();
    expect(
      screen.getByText(
        'The condition could not be saved. Please try again, or contact your system administrator if the problem continues.',
      ),
    ).toBeInTheDocument();

    consoleSpy.mockRestore();
  });

  it('validates the form against the provided zod schema before submitting it', async () => {
    const user = userEvent.setup();

    mockUseConditionsSearch.mockReturnValue({
      searchResults: searchedCondition,
      error: null,
      isSearching: false,
    });

    mockCreateCondition.mockResolvedValue({ status: 201, body: 'Condition created' } as unknown as FetchResponse);

    renderConditionsForm();

    const conditionSearchInput = screen.getByRole('searchbox', { name: /enter condition/i });
    const submitButton = screen.getByRole('button', { name: /save & close/i });
    await user.click(submitButton);

    expect(screen.getByText(/a condition is required/i)).toBeInTheDocument();
    expect(screen.queryByText(/a clinical status is required/i)).not.toBeInTheDocument();

    await user.type(conditionSearchInput, 'Headache');
    await user.click(screen.getByRole('button', { name: /headache/i }));
    await user.click(submitButton);

    expect(screen.queryByText(/a condition is required/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/a clinical status is required/i)).not.toBeInTheDocument();

    await waitFor(() => {
      expect(mockShowSnackbar).toHaveBeenCalled();
    });
    expect(mockShowSnackbar).toHaveBeenCalledWith({
      kind: 'success',
      subtitle: 'It is now visible on the Conditions page',
      title: 'Condition saved',
    });
  });

  it('requires selecting a condition result before submitting typed search text', async () => {
    const user = userEvent.setup();

    mockCreateCondition.mockClear();
    mockUseConditionsSearch.mockReturnValue({
      searchResults: [],
      error: null,
      isSearching: false,
    });

    renderConditionsForm();

    const conditionSearchInput = screen.getByRole('searchbox', { name: /enter condition/i });
    const submitButton = screen.getByRole('button', { name: /save & close/i });

    await user.type(conditionSearchInput, 'Definitely not a condition');
    await user.click(submitButton);

    expect(await screen.findByText(/a condition is required/i)).toBeInTheDocument();
    expect(mockCreateCondition).not.toHaveBeenCalled();
  });

  it('launching the form with an existing condition prepopulates the form with the condition details', async () => {
    const user = userEvent.setup();

    const conditionToEdit = {
      clinicalStatus: 'Active',
      conceptId: '117399AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      display: 'Hypertension',
      abatementDateTime: undefined,
      onsetDateTime: '2020-08-19T00:00:00+00:00',
      recordedDate: '2020-08-19T18:34:48+00:00',
      id: 'f4ee2cfe-3880-4ea2-a5a6-82aa8a0f6389',
    };

    mockOpenmrsFetch.mockResolvedValue({ data: mockFhirConditionsResponse } as FetchResponse);

    renderConditionsForm({ condition: conditionToEdit, formContext: 'editing' });
    expect(screen.getByText('Edit condition')).toBeInTheDocument();

    expect(screen.queryByRole('searchbox', { name: /enter condition/i })).not.toBeInTheDocument();

    const inactiveStatusInput = screen.getByLabelText(/inactive/i);
    const submitButton = screen.getByRole('button', { name: /save & close/i });

    await user.click(inactiveStatusInput);
    await user.click(submitButton);
  });

  it('submits a new condition with a clinical note when provided', async () => {
    const user = userEvent.setup();

    mockCreateCondition.mockClear();
    mockUseConditionsSearch.mockReturnValue({
      searchResults: searchedCondition,
      error: null,
      isSearching: false,
    });

    renderConditionsForm();

    await user.type(screen.getByRole('searchbox', { name: /enter condition/i }), 'Headache');
    await user.click(screen.getByRole('button', { name: /headache/i }));

    const noteField = screen.getByRole('textbox', { name: /note/i });
    await user.type(noteField, 'Triggered by bright lights');
    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await waitFor(() => {
      expect(mockCreateCondition).toHaveBeenCalledWith(
        expect.objectContaining({
          clinicalStatus: 'active',
          conceptId: searchedCondition[0].uuid,
          display: searchedCondition[0].display,
          note: 'Triggered by bright lights',
        }),
      );
    });
  });

  it('submits a new condition cleanly when the optional note is left blank', async () => {
    const user = userEvent.setup();

    mockCreateCondition.mockClear();
    mockUseConditionsSearch.mockReturnValue({
      searchResults: searchedCondition,
      error: null,
      isSearching: false,
    });

    renderConditionsForm();

    await user.type(screen.getByRole('searchbox', { name: /enter condition/i }), 'Headache');
    await user.click(screen.getByRole('button', { name: /headache/i }));
    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await waitFor(() => {
      expect(mockCreateCondition).toHaveBeenCalledWith(
        expect.objectContaining({
          conceptId: searchedCondition[0].uuid,
          note: '',
        }),
      );
    });
  });

  it('prepopulates existing note when editing a condition and submits updated note', async () => {
    const user = userEvent.setup();

    mockUpdateCondition.mockClear();
    mockUpdateCondition.mockResolvedValue({ status: 200 } as unknown as FetchResponse);

    renderConditionsForm({
      condition: {
        ...conditionToEdit,
        note: 'Initial clinical observation',
      },
      formContext: 'editing',
    });

    const noteField = screen.getByRole('textbox', { name: /note/i });
    expect(noteField).toHaveValue('Initial clinical observation');

    await user.clear(noteField);
    await user.type(noteField, 'Updated clinical observation');
    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await waitFor(() => {
      expect(mockUpdateCondition).toHaveBeenCalledWith(
        conditionToEdit.id,
        expect.objectContaining({
          conceptId: conditionToEdit.conceptId,
          display: conditionToEdit.display,
          note: 'Updated clinical observation',
        }),
      );
    });
  });

  it('allows clearing an existing note when editing a condition', async () => {
    const user = userEvent.setup();
    const mockMutate = vi.fn().mockResolvedValue(undefined);

    mockUseConditions.mockReturnValue({
      conditions: [
        {
          ...conditionToEdit,
          note: 'Note to be removed',
        },
      ],
      error: null,
      isLoading: false,
      isValidating: false,
      mutate: mockMutate,
    });
    mockUpdateCondition.mockClear();
    mockUpdateCondition.mockResolvedValue({ status: 200 } as unknown as FetchResponse);

    renderConditionsForm({
      condition: {
        ...conditionToEdit,
        note: 'Note to be removed',
      },
      formContext: 'editing',
    });

    const noteField = screen.getByRole('textbox', { name: /note/i });
    expect(noteField).toHaveValue('Note to be removed');

    await user.clear(noteField);
    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await waitFor(() => {
      expect(mockUpdateCondition).toHaveBeenCalledWith(
        conditionToEdit.id,
        expect.objectContaining({
          conceptId: conditionToEdit.conceptId,
          display: conditionToEdit.display,
          note: '',
        }),
      );
      expect(mockMutate).toHaveBeenCalled();
    });
  });
});

describe('Duplicate condition detection', () => {
  const hypertensionSearchResult = [
    {
      display: 'Hypertension',
      uuid: '117399AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    },
  ];

  it('shows a warning when selecting a condition that already exists as active', async () => {
    const user = userEvent.setup();

    mockUseConditionsSearch.mockReturnValue({
      searchResults: hypertensionSearchResult,
      error: null,
      isSearching: false,
    });

    mockUseConditions.mockReturnValue({
      conditions: [
        {
          clinicalStatus: 'Active',
          conceptId: '117399AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          display: 'Hypertension',
          onsetDateTime: '2020-08-19T00:00:00+00:00',
          recordedDate: '2020-08-19T18:34:48+00:00',
          id: 'f4ee2cfe-3880-4ea2-a5a6-82aa8a0f6389',
        },
      ],
      error: null,
      isLoading: false,
      isValidating: false,
      mutate: vi.fn().mockResolvedValue(undefined),
    });

    renderConditionsForm();

    const conditionSearchInput = screen.getByRole('searchbox', { name: /enter condition/i });
    await user.type(conditionSearchInput, 'Hypertension');
    await user.click(screen.getByRole('button', { name: /hypertension/i }));

    expect(screen.getByText(/hypertension is already on this patient's active problem list/i)).toBeInTheDocument();

    // Save button should still be enabled (non-blocking)
    expect(screen.getByRole('button', { name: /save & close/i })).toBeEnabled();
  });

  it('does not escape apostrophes in duplicate warning condition names', async () => {
    const user = userEvent.setup();
    const translationMock = useTranslation();
    const tSpy = vi.spyOn(translationMock, 't');
    const huntingtonCondition = {
      display: "Huntington's chorea",
      uuid: '1234567890AAAAAAAAAAAAAAAAAAAAAAAAAA',
    };

    try {
      mockUseConditionsSearch.mockReturnValue({
        searchResults: [huntingtonCondition],
        error: null,
        isSearching: false,
      });

      mockUseConditions.mockReturnValue({
        conditions: [
          {
            clinicalStatus: 'Active',
            conceptId: huntingtonCondition.uuid,
            display: huntingtonCondition.display,
            onsetDateTime: '2020-08-19T00:00:00+00:00',
            recordedDate: '2020-08-19T18:34:48+00:00',
            id: 'f4ee2cfe-3880-4ea2-a5a6-82aa8a0f6389',
          },
        ],
        error: null,
        isLoading: false,
        isValidating: false,
        mutate: vi.fn().mockResolvedValue(undefined),
      });

      renderConditionsForm();

      const conditionSearchInput = screen.getByRole('searchbox', { name: /enter condition/i });
      await user.type(conditionSearchInput, "Huntington's");
      await user.click(screen.getByRole('button', { name: /huntington's chorea/i }));

      expect(
        screen.getByText(/huntington's chorea is already on this patient's active problem list/i),
      ).toBeInTheDocument();
      expect(tSpy).toHaveBeenCalledWith(
        'duplicateActiveConditionSubtitle',
        "{{conditionName}} is already on this patient's active problem list. Saving will create a duplicate.",
        { conditionName: huntingtonCondition.display, interpolation: { escapeValue: false } },
      );
    } finally {
      tSpy.mockRestore();
    }
  });

  it('shows a different warning when selecting a condition that exists as inactive', async () => {
    const user = userEvent.setup();

    mockUseConditions.mockReturnValue({
      conditions: [
        {
          clinicalStatus: 'Inactive',
          conceptId: '117399AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          display: 'Hypertension',
          onsetDateTime: '2020-07-01T00:00:00+00:00',
          recordedDate: '2020-08-19T18:35:08+00:00',
          id: 'b1bc2101-e322-4bbe-a651-200bd0d4e1ad',
        },
      ],
      error: null,
      isLoading: false,
      isValidating: false,
      mutate: vi.fn().mockResolvedValue(undefined),
    });

    mockUseConditionsSearch.mockReturnValue({
      searchResults: hypertensionSearchResult,
      error: null,
      isSearching: false,
    });

    renderConditionsForm();

    const conditionSearchInput = screen.getByRole('searchbox', { name: /enter condition/i });
    await user.type(conditionSearchInput, 'Hypertension');
    await user.click(screen.getByRole('button', { name: /hypertension/i }));

    expect(screen.getByText(/was previously recorded and is now inactive/i)).toBeInTheDocument();
    expect(
      screen.getByText(/consider reactivating the existing record instead of creating a new one/i),
    ).toBeInTheDocument();

    expect(screen.getByRole('button', { name: /save & close/i })).toBeEnabled();
  });

  it('does not show a duplicate warning when selecting a condition not on the patient problem list', async () => {
    const user = userEvent.setup();

    mockUseConditionsSearch.mockReturnValue({
      searchResults: searchedCondition,
      error: null,
      isSearching: false,
    });

    mockUseConditions.mockReturnValue({
      conditions: [
        {
          clinicalStatus: 'Active',
          conceptId: '117399AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          display: 'Hypertension',
          onsetDateTime: '2020-08-19T00:00:00+00:00',
          recordedDate: '2020-08-19T18:34:48+00:00',
          id: 'f4ee2cfe-3880-4ea2-a5a6-82aa8a0f6389',
        },
      ],
      error: null,
      isLoading: false,
      isValidating: false,
      mutate: vi.fn().mockResolvedValue(undefined),
    });

    renderConditionsForm();

    const conditionSearchInput = screen.getByRole('searchbox', { name: /enter condition/i });
    await user.type(conditionSearchInput, 'Headache');
    await user.click(screen.getByRole('button', { name: /headache/i }));

    expect(screen.queryByText(/already on this patient.*active problem list/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/was previously recorded and is now inactive/i)).not.toBeInTheDocument();
  });

  it('removes the duplicate warning when the search input is cleared', async () => {
    const user = userEvent.setup();

    mockUseConditionsSearch.mockReturnValue({
      searchResults: hypertensionSearchResult,
      error: null,
      isSearching: false,
    });

    mockUseConditions.mockReturnValue({
      conditions: [
        {
          clinicalStatus: 'Active',
          conceptId: '117399AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          display: 'Hypertension',
          onsetDateTime: '2020-08-19T00:00:00+00:00',
          recordedDate: '2020-08-19T18:34:48+00:00',
          id: 'f4ee2cfe-3880-4ea2-a5a6-82aa8a0f6389',
        },
      ],
      error: null,
      isLoading: false,
      isValidating: false,
      mutate: vi.fn().mockResolvedValue(undefined),
    });

    renderConditionsForm();

    const conditionSearchInput = screen.getByRole('searchbox', { name: /enter condition/i });
    await user.type(conditionSearchInput, 'Hypertension');
    await user.click(screen.getByRole('button', { name: /hypertension/i }));

    expect(screen.getByText(/already on this patient.*active problem list/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /clear search input/i }));

    expect(screen.queryByText(/already on this patient.*active problem list/i)).not.toBeInTheDocument();
  });

  it('shows active-duplicate warning when both active and inactive duplicates exist', async () => {
    const user = userEvent.setup();

    mockUseConditionsSearch.mockReturnValue({
      searchResults: hypertensionSearchResult,
      error: null,
      isSearching: false,
    });

    mockUseConditions.mockReturnValue({
      conditions: [
        {
          clinicalStatus: 'Inactive',
          conceptId: '117399AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          display: 'Hypertension',
          onsetDateTime: '2019-03-12T00:00:00+00:00',
          recordedDate: '2019-03-12T18:34:48+00:00',
          id: 'aa111111-1111-1111-1111-111111111111',
        },
        {
          clinicalStatus: 'Active',
          conceptId: '117399AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          display: 'Hypertension',
          onsetDateTime: '2020-08-19T00:00:00+00:00',
          recordedDate: '2020-08-19T18:34:48+00:00',
          id: 'bb222222-2222-2222-2222-222222222222',
        },
      ],
      error: null,
      isLoading: false,
      isValidating: false,
      mutate: vi.fn().mockResolvedValue(undefined),
    });

    renderConditionsForm();

    const conditionSearchInput = screen.getByRole('searchbox', { name: /enter condition/i });
    await user.type(conditionSearchInput, 'Hypertension');
    await user.click(screen.getByRole('button', { name: /hypertension/i }));

    expect(screen.getByText(/already on this patient.*active problem list/i)).toBeInTheDocument();
    expect(screen.queryByText(/was previously recorded and is now inactive/i)).not.toBeInTheDocument();
  });

  it('allows saving a condition even when a duplicate warning is shown', async () => {
    const user = userEvent.setup();

    mockUseConditionsSearch.mockReturnValue({
      searchResults: hypertensionSearchResult,
      error: null,
      isSearching: false,
    });

    const mockMutate = vi.fn().mockResolvedValue(undefined);
    mockUseConditions.mockReturnValue({
      conditions: [
        {
          clinicalStatus: 'Active',
          conceptId: '117399AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          display: 'Hypertension',
          onsetDateTime: '2020-08-19T00:00:00+00:00',
          recordedDate: '2020-08-19T18:34:48+00:00',
          id: 'f4ee2cfe-3880-4ea2-a5a6-82aa8a0f6389',
        },
      ],
      error: null,
      isLoading: false,
      isValidating: false,
      mutate: mockMutate,
    });

    mockCreateCondition.mockResolvedValue({ status: 201, body: 'Condition created' } as unknown as FetchResponse);

    renderConditionsForm();

    const conditionSearchInput = screen.getByRole('searchbox', { name: /enter condition/i });
    await user.type(conditionSearchInput, 'Hypertension');
    await user.click(screen.getByRole('button', { name: /hypertension/i }));

    expect(screen.getByText(/already on this patient.*active problem list/i)).toBeInTheDocument();

    const onsetDateInput = screen.getByRole('textbox', { name: /onset date/i });
    await user.click(onsetDateInput);
    await user.paste('2020-05-05');
    await user.click(screen.getByRole('button', { name: /save & close/i }));

    await waitFor(() => {
      expect(mockCreateCondition).toHaveBeenCalled();
    });
  });
});

it.each(['small-desktop', 'tablet'] as const)('supports keyboard selection on %s', async (layout) => {
  vi.mocked(useLayoutType).mockReturnValue(layout);
  mockUseConditionsSearch.mockReturnValue({
    searchResults: [
      searchedCondition[0],
      { ...searchedCondition[0], uuid: 'second-condition', display: 'Second condition' },
    ],
    error: null,
    isSearching: false,
  });
  const user = userEvent.setup();
  renderConditionsForm();
  expect(screen.getByText('Record condition')).toBeInTheDocument();
  const input = screen.getByRole('searchbox', { name: /enter condition/i });
  await user.type(input, 'Headache');
  const result = screen.getByRole('button', { name: /headache/i });
  await user.keyboard('{ArrowDown}');
  expect(result).toHaveFocus();
  const second = screen.getByRole('button', { name: 'Second condition' });
  await user.keyboard('{ArrowDown}');
  expect(second).toHaveFocus();
  await user.keyboard('{ArrowDown}');
  expect(result).toHaveFocus();
  await user.keyboard('{End}');
  expect(second).toHaveFocus();
  await user.keyboard('{Home}');
  expect(result).toHaveFocus();
  await user.keyboard('{Escape}');
  expect(input).toHaveFocus();
  await user.keyboard('{ArrowUp}');
  expect(second).toHaveFocus();
  await user.keyboard('{ArrowUp}{Enter}');
  expect(input).toHaveFocus();
  expect(input).toHaveValue('Headache');
  expect(screen.queryByRole('list', { name: 'Condition search results' })).not.toBeInTheDocument();
});

it.each(['small-desktop', 'tablet'] as const)('uses the edit title on %s', (layout) => {
  vi.mocked(useLayoutType).mockReturnValue(layout);
  renderConditionsForm({ formContext: 'editing' });
  expect(screen.getByText('Edit condition')).toBeInTheDocument();
  expect(screen.queryByText('Record condition')).not.toBeInTheDocument();
});

it.each(['result', 'outside', 'body'])(
  'allows continued keyboard use after results refresh when the user chooses %s',
  async (target) => {
    mockUseConditionsSearch.mockReturnValue({ searchResults: searchedCondition, error: null, isSearching: false });
    const { rerender } = render(<ConditionsForm {...defaultProps} />);
    const user = userEvent.setup();
    const input = screen.getByRole('searchbox');
    await user.type(input, 'Headache');
    const result = screen.getByRole('button', { name: searchedCondition[0].display });
    await user.keyboard('{ArrowDown}');
    expect(result).toHaveFocus();

    const outside = screen.getByRole('radio', { name: /^inactive/i });
    if (target === 'outside') await user.click(outside);
    if (target === 'body') await user.click(screen.getByText('Record condition', { exact: true }));

    mockUseConditionsSearch.mockReturnValue({ searchResults: [], error: null, isSearching: true });
    rerender(<ConditionsForm {...defaultProps} />);
    expect(result).not.toBeInTheDocument();
    expect(target === 'outside' ? outside : target === 'body' ? document.body : input).toHaveFocus();
    await user.keyboard('s');
    expect(input).toHaveValue(target === 'result' ? 'Headaches' : 'Headache');
    if (target === 'outside') expect(outside).toBeChecked();
  },
);
