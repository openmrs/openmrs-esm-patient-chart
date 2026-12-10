import React from 'react';
import { vi, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ErrorState } from '@openmrs/esm-patient-common-lib';
import { usePatientLists } from '../patient-lists.resource';
import PatientListsWorkspace from './patient-lists.workspace';

const mockUsePatientLists = vi.mocked(usePatientLists);

vi.mock('../patient-lists.resource', async () => {
  const original = (await vi.importActual('../patient-lists.resource')) as object;

  return {
    ...original,
    usePatientLists: vi.fn(),
  };
});

it('renders an empty state if patient list data is unavailable', async () => {
  mockUsePatientLists.mockReturnValue({
    isLoading: false,
    error: null,
    patientLists: [],
    mutate: vi.fn(),
    isValidating: false,
  });
  renderPatientListWorkspace();

  expect(screen.getByTitle(/empty data illustration/i)).toBeInTheDocument();
  expect(screen.getByText(/no patient lists to display/i)).toBeInTheDocument();
});

it('renders an error state instead of the empty state if the patient lists fail to load', () => {
  const error = new Error('Internal Server Error');
  mockUsePatientLists.mockReturnValue({
    isLoading: false,
    error,
    patientLists: [],
    mutate: vi.fn(),
    isValidating: false,
  });
  renderPatientListWorkspace();

  expect(ErrorState).toHaveBeenCalledWith(expect.objectContaining({ error, headerTitle: 'Patient lists' }), {});
  expect(screen.getByText('Error State')).toBeInTheDocument();
  expect(screen.queryByText(/no patient lists to display/i)).not.toBeInTheDocument();
});

it('renders a tabular overview of the available patient lists', async () => {
  const user = userEvent.setup();

  mockUsePatientLists.mockReturnValue({
    isLoading: false,
    error: null,
    patientLists: [
      {
        attributes: [],
        description:
          'Cardiovascular Outcomes in Type 2 Diabetes (COTD Study): A Longitudinal Assessment of a New Diabetes Medication',
        id: '4dcb7061-fcad-4542-b219-4c197c117050',
        name: 'COTD Study',
        size: 2,
        startDate: '2023-11-14T23:45:51.000+0000',
        type: 'My List',
      },
    ],
    mutate: vi.fn(),
    isValidating: false,
  });

  renderPatientListWorkspace();

  await screen.findByRole('table');

  const searchbox = screen.getByRole('searchbox');

  const columnHeaders = [/list name/, /list type/, /no\. of patients/];

  columnHeaders.forEach((header) =>
    expect(screen.getByRole('columnheader', { name: new RegExp(header, 'i') })).toBeInTheDocument(),
  );

  expect(screen.getByRole('row', { name: /COTD Study My List 2/i })).toBeInTheDocument();

  await user.type(searchbox, 'Gamma Ray 1 Cohort');

  expect(screen.getByText(/no matching lists to display/i)).toBeInTheDocument();
  expect(screen.getByText(/check the filters above/i)).toBeInTheDocument();

  await user.clear(searchbox);
  await user.type(searchbox, 'COTD');
  expect(screen.getByRole('row', { name: /COTD Study My List 2/i })).toBeInTheDocument();
});

function renderPatientListWorkspace() {
  render(
    <PatientListsWorkspace
      workspaceName={''}
      launchChildWorkspace={vi.fn()}
      closeWorkspace={vi.fn()}
      workspaceProps={{}}
      windowProps={{}}
      groupProps={{
        showPatientBanner: 'tabletOnly',
        patient: null,
        patientUuid: null,
        activeVisit: null,
      }}
      windowName={''}
      isRootWorkspace={false}
      showActionMenu={true}
    />,
  );
}
