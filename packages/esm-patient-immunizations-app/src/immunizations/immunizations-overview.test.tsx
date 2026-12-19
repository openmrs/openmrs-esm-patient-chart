import React from 'react';
import { vi, describe, it, expect, type Mock } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, within } from '@testing-library/react';
import { useFhirFetchAll } from '@openmrs/esm-framework';
import { ErrorState } from '@openmrs/esm-patient-common-lib';
import { mockImmunizationData } from '__mocks__';
import { mockPatient, patientChartBasePath, renderWithSwr, waitForLoadingToFinish } from 'tools';
import ImmunizationsOverview from './immunizations-overview.component';

const testProps = {
  basePath: patientChartBasePath,
  patient: mockPatient,
  patientUuid: mockPatient.id,
};

const mockUseFhirFetchAll = useFhirFetchAll as Mock;

function mockImmunization(display: string, occurrenceDateTime: string) {
  return {
    resourceType: 'Immunization',
    id: display,
    vaccineCode: { coding: [{ code: display, display }] },
    occurrenceDateTime,
  };
}

function getVaccineNames() {
  const [, ...rows] = screen.getAllByRole('row');
  return rows.map((row) => within(row).getAllByRole('cell')[0].textContent);
}

describe('ImmunizationOverview', () => {
  it('renders an empty state view of immunizations data is unavailable', async () => {
    mockUseFhirFetchAll.mockReturnValueOnce({ data: [] });

    renderWithSwr(<ImmunizationsOverview {...testProps} />);

    await waitForLoadingToFinish();

    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /immunizations/i })).toBeInTheDocument();
    expect(screen.getByTitle(/Empty data illustration/i)).toBeInTheDocument();
    expect(screen.getByText(/There are no immunizations to display for this patient/i)).toBeInTheDocument();
    expect(screen.getByText(/Record immunizations/i)).toBeInTheDocument();
  });

  it('renders an error state view if there is a problem fetching immunization data', async () => {
    const error = {
      message: 'You are not logged in',
      response: {
        status: 401,
        statusText: 'Unauthorized',
      },
    };

    mockUseFhirFetchAll.mockReturnValue({
      data: null,
      error,
      isLoading: false,
      isValidating: false,
      mutate: vi.fn(),
    });

    renderWithSwr(<ImmunizationsOverview {...testProps} />);

    await waitForLoadingToFinish();

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(ErrorState).toHaveBeenCalledWith(expect.objectContaining({ error, headerTitle: 'Immunizations' }), {});
  });

  it('renders a tabular overview of recently administered immunizations if available', async () => {
    mockUseFhirFetchAll.mockReturnValueOnce({ data: mockImmunizationData });

    renderWithSwr(<ImmunizationsOverview {...testProps} />);

    await waitForLoadingToFinish();

    expect(screen.getByRole('heading', { name: /immunizations/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /add/i })).toBeInTheDocument();

    const expectedColumnHeaders = [/recent vaccination/, /vaccination date/];
    expectedColumnHeaders.forEach((header) => {
      expect(screen.getByRole('columnheader', { name: new RegExp(header, 'i') })).toBeInTheDocument();
    });

    const expectedTableRows = [/rotavirus sept 2018/, /polio nov 2018/, /influenza may 2018/];
    expectedTableRows.forEach((row) => {
      expect(screen.getByRole('row', { name: new RegExp(row, 'i') })).toBeInTheDocument();
    });

    expect(screen.getAllByRole('row').length).toEqual(4);
    expect(screen.getByText(/1–3 of 3 items/i)).toBeInTheDocument();
  });

  it('sorts the immunizations by date across all pages', async () => {
    const user = userEvent.setup();

    mockUseFhirFetchAll.mockReturnValue({
      data: [
        mockImmunization('Influenza', '2024-09-03T09:00:00+00:00'),
        mockImmunization('Measles', '2023-12-20T09:00:00+00:00'),
        mockImmunization('Polio', '2022-04-28T09:00:00+00:00'),
        mockImmunization('Rotavirus', '2021-06-05T09:00:00+00:00'),
        mockImmunization('Tetanus', '2020-02-15T09:00:00+00:00'),
        mockImmunization('BCG', '2019-08-09T09:00:00+00:00'),
      ],
    });

    renderWithSwr(<ImmunizationsOverview {...testProps} />);

    await waitForLoadingToFinish();

    const vaccinationDateButton = screen.getByRole('button', { name: /vaccination date/i });

    await user.click(vaccinationDateButton);
    expect(screen.getByRole('columnheader', { name: /vaccination date/i })).toHaveAttribute('aria-sort', 'ascending');
    expect(getVaccineNames()).toEqual(['BCG', 'Tetanus', 'Rotavirus', 'Polio', 'Measles']);

    await user.click(screen.getByRole('button', { name: /next page/i }));
    expect(getVaccineNames()).toEqual(['Influenza']);

    await user.click(screen.getByRole('button', { name: /previous page/i }));
    await user.click(vaccinationDateButton);
    expect(getVaccineNames()).toEqual(['Influenza', 'Measles', 'Polio', 'Rotavirus', 'Tetanus']);

    await user.click(screen.getByRole('button', { name: /recent vaccination/i }));
    expect(getVaccineNames()).toEqual(['BCG', 'Influenza', 'Measles', 'Polio', 'Rotavirus']);
  });
});
