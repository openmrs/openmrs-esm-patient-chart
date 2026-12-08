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
import { ErrorState } from '@openmrs/esm-patient-common-lib';
import { type ConfigObject, configSchema } from '../config-schema';
import { mockFhirConditionsResponse } from '__mocks__';
import { mockPatient, renderWithSwr, waitForLoadingToFinish } from 'tools';
import ConditionsOverview from './conditions-overview.component';

const mockUseConfig = vi.mocked(useConfig<ConfigObject>);
const mockOpenmrsFetch = vi.mocked(openmrsFetch);
const mockLaunchWorkspace = vi.mocked(launchWorkspace2);

mockUseConfig.mockReturnValue({
  ...getDefaultsFromConfigSchema(configSchema),
  conditionPageSize: 5,
});

describe('ConditionsOverview', () => {
  it('renders an empty state view if conditions data is unavailable', async () => {
    mockOpenmrsFetch.mockResolvedValueOnce({ data: [] } as FetchResponse);

    renderWithSwr(<ConditionsOverview patientUuid={mockPatient.id} />);

    await waitForLoadingToFinish();

    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /conditions/i })).toBeInTheDocument();
    expect(screen.getByTitle(/Empty data illustration/i)).toBeInTheDocument();
    expect(screen.getByText(/There are no conditions to display for this patient/i)).toBeInTheDocument();
    expect(screen.getByText(/record conditions/i)).toBeInTheDocument();
  });

  it('renders an error state view if there is a problem fetching conditions', async () => {
    const error = {
      message: 'You are not logged in',
      response: {
        status: 401,
        statusText: 'Unauthorized',
      },
    };

    mockOpenmrsFetch.mockRejectedValueOnce(error);

    renderWithSwr(<ConditionsOverview patientUuid={mockPatient.id} />);

    await waitForLoadingToFinish();

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(ErrorState).toHaveBeenCalledWith(expect.objectContaining({ error, headerTitle: 'Conditions' }), {});
  });

  it("renders an overview of the patient's conditions when present", async () => {
    const user = userEvent.setup();

    mockOpenmrsFetch.mockResolvedValueOnce({ data: mockFhirConditionsResponse } as FetchResponse);

    renderWithSwr(<ConditionsOverview patientUuid={mockPatient.id} />);

    await waitForLoadingToFinish();

    expect(screen.getByRole('heading', { name: /conditions/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add/i })).toBeInTheDocument();

    const expectedColumnHeaders = [/condition/, /date of onset/, /status/];
    expectedColumnHeaders.forEach((header) => {
      expect(screen.getByRole('columnheader', { name: new RegExp(header, 'i') })).toBeInTheDocument();
    });

    const expectedTableRows = [/hiv positive/, /malaria, confirmed/, /malaria sevère/, /anaemia/, /hypertension/];
    expectedTableRows.forEach((row) => {
      expect(screen.getByRole('row', { name: new RegExp(row, 'i') })).toBeInTheDocument();
    });

    expect(screen.getAllByRole('row').length).toEqual(6);
    expect(screen.getByText(/1–5 of 7 items/i)).toBeInTheDocument();

    const nextPageButton = screen.getByRole('button', { name: /next page/i });

    await user.click(nextPageButton);

    expect(screen.getAllByRole('row').length).toEqual(3);
  });

  it('does not render row expand buttons when no conditions have notes', async () => {
    mockOpenmrsFetch.mockResolvedValueOnce({ data: mockFhirConditionsResponse } as FetchResponse);

    renderWithSwr(<ConditionsOverview patientUuid={mockPatient.id} />);

    await waitForLoadingToFinish();

    expect(screen.queryByRole('button', { name: /expand current row/i })).not.toBeInTheDocument();
  });

  it('expands conditions with saved notes and renders conditions without notes cleanly', async () => {
    const user = userEvent.setup();
    const responseWithNotes = {
      ...mockFhirConditionsResponse,
      total: 2,
      entry: [
        {
          ...mockFhirConditionsResponse.entry[7],
          resource: {
            ...mockFhirConditionsResponse.entry[7].resource,
            note: [{ text: 'Patient tolerating ART well' }],
          },
        },
        mockFhirConditionsResponse.entry[6],
      ],
    };

    mockOpenmrsFetch.mockResolvedValueOnce({ data: responseWithNotes } as FetchResponse);

    renderWithSwr(<ConditionsOverview patientUuid={mockPatient.id} />);

    await waitForLoadingToFinish();

    const expandButtons = screen.getAllByRole('button', { name: /expand current row/i });
    expect(expandButtons).toHaveLength(1);

    const rowWithoutNote = screen.getByRole('row', { name: /malaria, confirmed/i });
    expect(within(rowWithoutNote).queryByRole('button', { name: /expand current row/i })).not.toBeInTheDocument();

    expect(screen.queryByText('Patient tolerating ART well')).not.toBeInTheDocument();

    await user.click(expandButtons[0]);
    expect(screen.getByText('Patient tolerating ART well')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /collapse current row/i }));
    expect(screen.queryByText('Patient tolerating ART well')).not.toBeInTheDocument();
  });

  it('sorts conditions in the direction shown by the header sort arrow', async () => {
    const user = userEvent.setup();

    mockOpenmrsFetch.mockResolvedValueOnce({ data: mockFhirConditionsResponse } as FetchResponse);

    renderWithSwr(<ConditionsOverview patientUuid={mockPatient.id} />);

    await waitForLoadingToFinish();

    const conditionHeader = screen.getByRole('columnheader', { name: /sort rows by condition header/i });
    const dataRowTexts = () =>
      screen
        .getAllByRole('row')
        .slice(1)
        .map((row) => row.textContent);
    const firstDataRow = () => screen.getAllByRole('row')[1];
    const secondDataRow = () => screen.getAllByRole('row')[2];
    const initialOrder = dataRowTexts();

    // The whole dataset is sorted, not just the visible page.
    await user.click(screen.getByRole('button', { name: /^condition$/i }));
    expect(conditionHeader).toHaveAttribute('aria-sort', 'ascending');
    expect(firstDataRow()).toHaveTextContent(/anaemia/i);
    expect(secondDataRow()).toHaveTextContent(/hiv positive/i);

    await user.click(screen.getByRole('button', { name: /^condition$/i }));
    expect(conditionHeader).toHaveAttribute('aria-sort', 'descending');
    expect(firstDataRow()).toHaveTextContent(/malaria/i);

    await user.click(screen.getByRole('button', { name: /^condition$/i }));
    expect(conditionHeader).toHaveAttribute('aria-sort', 'none');
    expect(dataRowTexts()).toEqual(initialOrder);
  });

  it('clicking the Add button or Record Conditions link launches the conditions form', async () => {
    const user = userEvent.setup();

    mockOpenmrsFetch.mockResolvedValueOnce({ data: [] } as FetchResponse);

    renderWithSwr(<ConditionsOverview patientUuid={mockPatient.id} />);

    await waitForLoadingToFinish();

    const recordConditionsLink = screen.getByRole('button', { name: /record conditions/i });

    await user.click(recordConditionsLink);

    expect(mockLaunchWorkspace).toHaveBeenCalledTimes(1);
    expect(mockLaunchWorkspace).toHaveBeenCalledWith('conditions-form-workspace', { formContext: 'creating' });
  });
});
