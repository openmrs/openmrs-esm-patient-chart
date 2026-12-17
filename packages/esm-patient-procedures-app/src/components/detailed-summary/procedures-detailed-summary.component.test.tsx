import React from 'react';
import { vi, describe, it, expect } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  type FetchResponse,
  getDefaultsFromConfigSchema,
  launchWorkspace2,
  openmrsFetch,
  useConfig,
} from '@openmrs/esm-framework';
import { type ConfigObject, configSchema } from '../../config-schema';
import { mockPatient, renderWithSwr, waitForLoadingToFinish } from 'tools';
import ProceduresDetailedSummary from './procedures-detailed-summary.component';
import { mockProceduresResponse } from '__mocks__';

vi.mock('./procedures-action-menu.component', () => ({
  ProceduresActionMenu: vi.fn().mockReturnValue(null),
}));

const mockUseConfig = vi.mocked(useConfig<ConfigObject>);
const mockOpenmrsFetch = vi.mocked(openmrsFetch);
const mockLaunchWorkspace2 = vi.mocked(launchWorkspace2);

mockUseConfig.mockReturnValue({
  ...getDefaultsFromConfigSchema(configSchema),
  detailedViewPageSize: 20,
});

function getProcedureNames() {
  // Each procedure has a row with an expand button, followed by the expanded row
  return screen
    .getAllByRole('row')
    .filter((row) => within(row).queryByRole('button', { name: /expand current row/i }))
    .map((row) => within(row).getAllByRole('cell')[1].textContent);
}

describe('ProceduresDetailedSummary', () => {
  it('renders an empty state view if procedures data is unavailable', async () => {
    mockOpenmrsFetch.mockResolvedValueOnce({ data: { results: [] } } as FetchResponse);

    renderWithSwr(<ProceduresDetailedSummary patient={mockPatient} />);

    await waitForLoadingToFinish();

    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /procedures/i })).toBeInTheDocument();
    expect(screen.getByTestId('empty-card-illustration')).toBeInTheDocument();
    expect(screen.getByText(/There are no procedures to display/i)).toBeInTheDocument();
  });

  it('renders an error state view if there is a problem fetching procedures', async () => {
    const error = {
      message: 'You are not logged in',
      response: {
        status: 401,
        statusText: 'Unauthorized',
      },
    };

    mockOpenmrsFetch.mockRejectedValueOnce(error);

    renderWithSwr(<ProceduresDetailedSummary patient={mockPatient} />);

    await waitForLoadingToFinish();

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText('Error State')).toBeInTheDocument();
  });

  it("renders a detailed summary of all the patient's procedures without pagination", async () => {
    mockOpenmrsFetch.mockResolvedValueOnce({ data: mockProceduresResponse } as FetchResponse);

    renderWithSwr(<ProceduresDetailedSummary patient={mockPatient} />);

    await waitForLoadingToFinish();

    expect(screen.getByRole('heading', { name: /procedures/i })).toBeInTheDocument();

    const expectedColumnHeaders = ['Procedure', 'Procedure type', 'Body site', 'Start date', 'End date', 'Status'];
    expectedColumnHeaders.forEach((header) => {
      expect(screen.getByRole('button', { name: header })).toBeInTheDocument();
    });

    // All 6 procedures should be displayed
    const expectedTableRows = [/appendectomy/i, /colonoscopy/i, /blood draw/i, /chest x-ray/i, /ecg/i, /mri brain/i];
    expectedTableRows.forEach((row) => {
      expect(screen.getByRole('row', { name: row })).toBeInTheDocument();
    });

    // Header row + 6 data rows + 6 collapsed expanded rows (CSS not loaded in Jest) = 13
    expect(screen.getAllByRole('row').length).toEqual(13);
    expect(screen.getByRole('button', { name: /next page/i })).toBeDisabled();
  });

  it('renders duration and notes in the expanded row', async () => {
    const user = userEvent.setup();

    mockOpenmrsFetch.mockResolvedValueOnce({ data: mockProceduresResponse } as FetchResponse);

    renderWithSwr(<ProceduresDetailedSummary patient={mockPatient} />);

    await waitForLoadingToFinish();

    const expandButtons = screen.getAllByRole('button', { name: /expand current row/i });
    await user.click(expandButtons[0]);

    expect(screen.getByText(/45 Minutes/i)).toBeInTheDocument();
    expect(screen.getByText(/Procedure went well/i)).toBeInTheDocument();
  });

  it('renders an "Add" button that launches the procedures form workspace', async () => {
    const user = userEvent.setup();

    mockOpenmrsFetch.mockResolvedValueOnce({ data: mockProceduresResponse } as FetchResponse);

    renderWithSwr(<ProceduresDetailedSummary patient={mockPatient} />);

    await waitForLoadingToFinish();

    const addButton = screen.getByRole('button', { name: /add/i });
    expect(addButton).toBeInTheDocument();

    await user.click(addButton);
    expect(mockLaunchWorkspace2).toHaveBeenCalledWith('procedures-form-workspace', { formContext: 'creating' });
  });

  it('sorts the procedures by end date and keeps those without one last', async () => {
    const user = userEvent.setup();
    const [procedure] = mockProceduresResponse.results;
    const results = [
      { ...procedure, uuid: '1', display: 'Ongoing', endDateTime: null },
      { ...procedure, uuid: '2', display: 'Sept 2024', endDateTime: '2024-09-03T10:00:00.000+0000' },
      { ...procedure, uuid: '3', display: 'Dec 2023', endDateTime: '2023-12-21T10:00:00.000+0000' },
      { ...procedure, uuid: '4', display: 'Apr 2022', endDateTime: '2022-04-28T10:00:00.000+0000' },
    ];
    mockOpenmrsFetch.mockResolvedValueOnce({ data: { ...mockProceduresResponse, results } } as FetchResponse);

    renderWithSwr(<ProceduresDetailedSummary patient={mockPatient} />);

    await waitForLoadingToFinish();

    const endDateButton = screen.getByRole('button', { name: 'End date' });

    await user.click(endDateButton);
    expect(screen.getByRole('columnheader', { name: /end date/i })).toHaveAttribute('aria-sort', 'ascending');
    expect(getProcedureNames()).toEqual(['Apr 2022', 'Dec 2023', 'Sept 2024', 'Ongoing']);

    await user.click(endDateButton);
    expect(getProcedureNames()).toEqual(['Sept 2024', 'Dec 2023', 'Apr 2022', 'Ongoing']);

    await user.click(endDateButton);
    expect(getProcedureNames()).toEqual(['Ongoing', 'Sept 2024', 'Dec 2023', 'Apr 2022']);
  });
});
