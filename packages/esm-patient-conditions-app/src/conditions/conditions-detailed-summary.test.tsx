import React from 'react';
import { vi, it, expect, type Mock } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { launchWorkspace2, useFhirFetchAll } from '@openmrs/esm-framework';
import { ErrorState } from '@openmrs/esm-patient-common-lib';
import { mockFhirConditionsResponse } from '__mocks__';
import { mockPatient, renderWithSwr, waitForLoadingToFinish } from 'tools';
import ConditionsDetailedSummary from './conditions-detailed-summary.component';

const mockUseFhirFetchAll = useFhirFetchAll as Mock;
const mockConditionResources = mockFhirConditionsResponse.entry.map((entry) => entry.resource);
const mockLaunchWorkspace = vi.mocked(launchWorkspace2);

it('renders an empty state view if conditions data is unavailable', async () => {
  // What useFhirFetchAll returns for a FHIR bundle with no results (no `entry` field).
  mockUseFhirFetchAll.mockReturnValueOnce({ data: [undefined] });

  renderWithSwr(<ConditionsDetailedSummary patient={mockPatient} />);

  await waitForLoadingToFinish();

  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /conditions/i })).toBeInTheDocument();
  expect(screen.getByTitle(/Empty data illustration/i)).toBeInTheDocument();
  expect(screen.getByText(/There are no conditions to display for this patient/i)).toBeInTheDocument();
  expect(screen.getByText(/Record conditions/i)).toBeInTheDocument();
});

it('renders an error state view if there is a problem fetching conditions data', async () => {
  const error = {
    message: 'You are not logged in',
    response: {
      status: 401,
      statusText: 'Unauthorized',
    },
  };

  mockUseFhirFetchAll.mockReturnValueOnce({ data: undefined, error });

  renderWithSwr(<ConditionsDetailedSummary patient={mockPatient} />);

  await waitForLoadingToFinish();

  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(ErrorState).toHaveBeenCalledWith(expect.objectContaining({ error, headerTitle: 'Conditions' }), {});
});

it('renders an error state view instead of loading forever if a later page of conditions fails', () => {
  const error = new Error('Failed to fetch the second page');
  // useFhirFetchAll keeps reporting that it is loading when a page after the first one fails.
  mockUseFhirFetchAll.mockReturnValueOnce({ data: undefined, error, isLoading: true });

  renderWithSwr(<ConditionsDetailedSummary patient={mockPatient} />);

  expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  expect(ErrorState).toHaveBeenCalledWith(expect.objectContaining({ error, headerTitle: 'Conditions' }), {});
});

it("renders a detailed summary of the patient's conditions when present", async () => {
  mockUseFhirFetchAll.mockReturnValue({ data: mockConditionResources });
  renderWithSwr(<ConditionsDetailedSummary patient={mockPatient} />);

  await waitForLoadingToFinish();

  expect(screen.getByRole('heading', { name: /conditions/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /add/i })).toBeInTheDocument();

  const expectedColumnHeaders = [/condition/, /date of onset/, /status/];
  expectedColumnHeaders.forEach((header) => {
    expect(screen.getByRole('columnheader', { name: new RegExp(header, 'i') })).toBeInTheDocument();
  });

  const expectedTableRows = [/hiv positive/, /malaria, confirmed/, /Malaria sevère/, /anaemia/];
  expectedTableRows.forEach((row) => {
    expect(screen.getByRole('row', { name: new RegExp(row, 'i') })).toBeInTheDocument();
  });
  expect(screen.getAllByRole('row').length).toEqual(8);
});

it('sorts conditions in the direction shown by the header sort arrow', async () => {
  const user = userEvent.setup();

  mockUseFhirFetchAll.mockReturnValue({ data: mockConditionResources });

  renderWithSwr(<ConditionsDetailedSummary patient={mockPatient} />);

  await waitForLoadingToFinish();

  const conditionHeader = screen.getByRole('columnheader', { name: /sort rows by condition header/i });
  const dataRows = () => screen.getAllByRole('row').slice(1);
  const dataRowTexts = () => dataRows().map((row) => row.textContent);
  const initialOrder = dataRowTexts();

  await user.click(screen.getByRole('button', { name: /^condition$/i }));
  expect(conditionHeader).toHaveAttribute('aria-sort', 'ascending');
  expect(dataRows()[0]).toHaveTextContent(/anaemia/i);
  expect(dataRows()[1]).toHaveTextContent(/hiv positive/i);
  expect(dataRows().at(-1)).toHaveTextContent(/malaria/i);

  await user.click(screen.getByRole('button', { name: /^condition$/i }));
  expect(conditionHeader).toHaveAttribute('aria-sort', 'descending');
  expect(dataRows()[0]).toHaveTextContent(/malaria/i);
  expect(dataRows().at(-1)).toHaveTextContent(/anaemia/i);

  await user.click(screen.getByRole('button', { name: /^condition$/i }));
  expect(conditionHeader).toHaveAttribute('aria-sort', 'none');
  expect(dataRowTexts()).toEqual(initialOrder);
});

it('clicking the Add button or Record Conditions link launches the conditions form', async () => {
  const user = userEvent.setup();

  // What useFhirFetchAll returns for a FHIR bundle with no results (no `entry` field).
  mockUseFhirFetchAll.mockReturnValueOnce({ data: [undefined] });

  renderWithSwr(<ConditionsDetailedSummary patient={mockPatient} />);

  await waitForLoadingToFinish();

  const recordConditionsLink = screen.getByText(/record conditions/i);

  await user.click(recordConditionsLink);

  expect(mockLaunchWorkspace).toHaveBeenCalledTimes(1);
  expect(mockLaunchWorkspace).toHaveBeenCalledWith('conditions-form-workspace', { formContext: 'creating' });
});
