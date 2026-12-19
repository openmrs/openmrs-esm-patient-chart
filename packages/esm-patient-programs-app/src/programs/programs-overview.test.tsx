import React from 'react';
import { vi, describe, it, expect, type Mock } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, within } from '@testing-library/react';
import { launchWorkspace2, openmrsFetch } from '@openmrs/esm-framework';
import { ErrorState } from '@openmrs/esm-patient-common-lib';
import { mockCareProgramsResponse, mockEnrolledInAllProgramsResponse, mockEnrolledProgramsResponse } from '__mocks__';
import { mockPatient, renderWithSwr, waitForLoadingToFinish } from 'tools';
import ProgramsOverview from './programs-overview.component';

const mockOpenmrsFetch = openmrsFetch as Mock;
const mockLaunchWorkspace = vi.mocked(launchWorkspace2);

const testProps = {
  basePath: `/patient/${mockPatient.id}/chart`,
  patientUuid: mockPatient.id,
};

function mockEnrollment(display: string, dateEnrolled: string, dateCompleted: string | null = null) {
  return { uuid: display, display, program: { uuid: `${display}-program` }, dateEnrolled, dateCompleted, states: [] };
}

function getProgramNames() {
  const [, ...rows] = screen.getAllByRole('row');
  return rows.map((row) => within(row).getAllByRole('cell')[0].textContent);
}

describe('ProgramsOverview', () => {
  it('renders an empty state view when the patient is not enrolled into any programs', async () => {
    mockOpenmrsFetch.mockReturnValueOnce({ data: { results: [] } });

    renderWithSwr(<ProgramsOverview {...testProps} />);

    await waitForLoadingToFinish();

    expect(screen.getByText(/Care Programs/i)).toBeInTheDocument();
    expect(screen.getByText(/There are no program enrollments to display for this patient/i)).toBeInTheDocument();
    expect(screen.getByText(/Record program enrollments/i)).toBeInTheDocument();
  });

  it('renders an error state view if there is a problem fetching program enrollments', async () => {
    const error = {
      message: 'You are not logged in',
      response: {
        status: 401,
        statusText: 'Unauthorized',
      },
    };
    mockOpenmrsFetch.mockRejectedValueOnce(error);

    renderWithSwr(<ProgramsOverview {...testProps} />);

    await waitForLoadingToFinish();

    expect(ErrorState).toHaveBeenCalledWith(expect.objectContaining({ error, headerTitle: 'Care Programs' }), {});
  });

  it("renders a tabular overview of the patient's active program enrollments when available", async () => {
    const user = userEvent.setup();

    mockOpenmrsFetch.mockReturnValueOnce({ data: { results: mockEnrolledProgramsResponse } });

    renderWithSwr(<ProgramsOverview {...testProps} />);

    await waitForLoadingToFinish();

    expect(screen.getByText(/Care Programs/i)).toBeInTheDocument();
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /active programs/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /date enrolled/i })).toBeInTheDocument();

    const addButton = screen.getByRole('button', { name: /add/i });
    const previousPageButton = screen.getByRole('button', { name: /previous page/i });
    const nextPageButton = screen.getByRole('button', { name: /next page/i });

    expect(addButton).toBeInTheDocument();
    expect(nextPageButton).toBeInTheDocument();
    expect(nextPageButton).toBeDisabled();
    expect(previousPageButton).toBeInTheDocument();
    expect(previousPageButton).toBeDisabled();
    const row = screen.getByRole('row', { name: /HIV Care and Treatment/i });
    expect(row).toBeInTheDocument();
    const actionMenuButton = within(row).getByRole('button', { name: /edit or delete program/i });
    expect(actionMenuButton).toBeInTheDocument();

    expect(addButton).toBeEnabled();
    await user.click(addButton);

    expect(mockLaunchWorkspace).toHaveBeenCalledWith('programs-form-workspace');

    await user.click(actionMenuButton);
    await user.click(screen.getByText('Edit'));

    expect(mockLaunchWorkspace).toHaveBeenCalledWith('programs-form-workspace', {
      programEnrollmentId: mockEnrolledProgramsResponse[0].uuid,
      workspaceTitle: 'Edit program enrollment',
    });
  });

  it('renders a notification if the patient is already enrolled in all available programs', async () => {
    mockOpenmrsFetch.mockReturnValueOnce({ data: { results: mockEnrolledInAllProgramsResponse } });
    mockOpenmrsFetch.mockReturnValueOnce({ data: { results: mockCareProgramsResponse } });

    renderWithSwr(<ProgramsOverview {...testProps} />);

    await waitForLoadingToFinish();

    expect(screen.getByRole('row', { name: /hiv care and treatment/i })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /hiv differentiated care/i })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /oncology screening and diagnosis/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add/i })).toBeDisabled();
    expect(screen.getByText(/enrolled in all programs/i)).toBeInTheDocument();
    expect(screen.getByText(/there are no more programs left to enroll this patient in/i)).toBeInTheDocument();
  });

  it('sorts the programs by date across all pages', async () => {
    const user = userEvent.setup();

    mockOpenmrsFetch.mockReturnValueOnce({
      data: {
        results: [
          mockEnrollment('Sept 2024', '2024-09-03T09:00:00.000+0000'),
          mockEnrollment('Dec 2023', '2023-12-20T09:00:00.000+0000'),
          mockEnrollment('Apr 2022', '2022-04-28T09:00:00.000+0000'),
          mockEnrollment('Jun 2021', '2021-06-05T09:00:00.000+0000'),
          mockEnrollment('Feb 2020', '2020-02-15T09:00:00.000+0000'),
          mockEnrollment('Aug 2019', '2019-08-09T09:00:00.000+0000'),
        ],
      },
    });

    renderWithSwr(<ProgramsOverview {...testProps} />);

    await waitForLoadingToFinish();

    const dateEnrolledButton = screen.getByRole('button', { name: /date enrolled/i });

    await user.click(dateEnrolledButton);
    expect(screen.getByRole('columnheader', { name: /date enrolled/i })).toHaveAttribute('aria-sort', 'ascending');
    expect(getProgramNames()).toEqual(['Aug 2019', 'Feb 2020', 'Jun 2021', 'Apr 2022', 'Dec 2023']);

    await user.click(screen.getByRole('button', { name: /next page/i }));
    expect(getProgramNames()).toEqual(['Sept 2024']);

    await user.click(screen.getByRole('button', { name: /previous page/i }));
    await user.click(dateEnrolledButton);
    expect(getProgramNames()).toEqual(['Sept 2024', 'Dec 2023', 'Apr 2022', 'Jun 2021', 'Feb 2020']);

    expect(screen.queryByRole('button', { name: /^actions$/i })).not.toBeInTheDocument();
  });
});
