import React from 'react';
import { beforeEach, vi, it, expect, type Mock } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { launchWorkspace2, openmrsFetch, useSession, userHasAccess } from '@openmrs/esm-framework';
import { ErrorState } from '@openmrs/esm-patient-common-lib';
import { mockFhirConditionsResponse, mockSessionDataResponse } from '__mocks__';
import { mockPatient, renderWithSwr, waitForLoadingToFinish } from 'tools';
import ConditionsDetailedSummary from './conditions-detailed-summary.component';

const mockUseSession = vi.mocked(useSession);
const mockUserHasAccess = vi.mocked(userHasAccess);
const mockOpenmrsFetch = openmrsFetch as Mock;
const mockLaunchWorkspace = vi.mocked(launchWorkspace2);

beforeEach(() => {
  mockUseSession.mockReturnValue(mockSessionDataResponse.data as any);
  mockUserHasAccess.mockReturnValue(true);
});

it('renders an empty state view if conditions data is unavailable', async () => {
  mockOpenmrsFetch.mockReturnValueOnce({ data: [] });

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

  mockOpenmrsFetch.mockRejectedValueOnce(error);

  renderWithSwr(<ConditionsDetailedSummary patient={mockPatient} />);

  await waitForLoadingToFinish();

  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(ErrorState).toHaveBeenCalledWith(expect.objectContaining({ error, headerTitle: 'Conditions' }), {});
});

it("renders a detailed summary of the patient's conditions when present", async () => {
  mockOpenmrsFetch.mockReturnValueOnce({ data: mockFhirConditionsResponse });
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

  mockOpenmrsFetch.mockReturnValueOnce({ data: mockFhirConditionsResponse });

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

  mockOpenmrsFetch.mockReturnValueOnce({ data: [] });

  renderWithSwr(<ConditionsDetailedSummary patient={mockPatient} />);

  await waitForLoadingToFinish();

  const recordConditionsLink = screen.getByText(/record conditions/i);

  await user.click(recordConditionsLink);

  expect(mockLaunchWorkspace).toHaveBeenCalledTimes(1);
  expect(mockLaunchWorkspace).toHaveBeenCalledWith('conditions-form-workspace', { formContext: 'creating' });
});

it('hides the Add button for users without the Edit Conditions privilege', async () => {
  mockUserHasAccess.mockReturnValue(false);
  mockOpenmrsFetch.mockReturnValueOnce({ data: mockFhirConditionsResponse });

  renderWithSwr(<ConditionsDetailedSummary patient={mockPatient} />);

  await waitForLoadingToFinish();
  expect(screen.getByRole('table')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /add/i })).not.toBeInTheDocument();
});

it('hides the Record conditions link for users without the Edit Conditions privilege', async () => {
  mockUserHasAccess.mockReturnValue(false);
  mockOpenmrsFetch.mockReturnValueOnce({ data: [] });

  renderWithSwr(<ConditionsDetailedSummary patient={mockPatient} />);

  await waitForLoadingToFinish();
  expect(screen.getByText(/there are no conditions to display/i)).toBeInTheDocument();
  expect(screen.queryByText(/record conditions/i)).not.toBeInTheDocument();
});
