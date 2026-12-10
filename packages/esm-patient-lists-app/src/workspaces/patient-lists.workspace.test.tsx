import React from 'react';
import { vi, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

it('lists the best search match first', async () => {
  const user = userEvent.setup();
  const list = (id: string, name: string) => ({
    attributes: [],
    description: '',
    id,
    name,
    size: 1,
    startDate: '2023-11-14T23:45:51.000+0000',
    type: 'My List',
  });

  mockUsePatientLists.mockReturnValue({
    isLoading: false,
    error: null,
    patientLists: [list('list-1', 'Hypertension in Vietnam cohort'), list('list-2', 'HIV Care')],
    mutate: vi.fn(),
    isValidating: false,
  });

  renderPatientListWorkspace();

  await user.type(screen.getByRole('searchbox'), 'hiv');

  const [, ...dataRows] = screen.getAllByRole('row');
  expect(dataRows.map((row) => within(row).getAllByRole('cell')[0].textContent)).toEqual([
    'HIV Care',
    'Hypertension in Vietnam cohort',
  ]);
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
