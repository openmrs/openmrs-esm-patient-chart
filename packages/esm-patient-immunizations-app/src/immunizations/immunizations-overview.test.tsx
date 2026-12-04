import React from 'react';
import { vi, describe, it, expect, beforeEach, type Mock } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen } from '@testing-library/react';
import { launchWorkspace2, useFhirFetchAll } from '@openmrs/esm-framework';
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
const mockLaunchWorkspace2 = vi.mocked(launchWorkspace2);
const mockLaunchFormCallback = vi.fn((workspaceProps?: object, windowProps?: object, groupProps?: object) =>
  mockLaunchWorkspace2('immunization-form-workspace', workspaceProps, windowProps, groupProps),
);
const mockUseLaunchWorkspaceRequiringVisit = vi.fn(
  (_patientUuid: string, _workspaceName: string) => mockLaunchFormCallback,
);

vi.mock('@openmrs/esm-patient-common-lib', async () => ({
  ...((await vi.importActual('@openmrs/esm-patient-common-lib')) as object),
  ErrorState: vi.fn(() => null),
  useLaunchWorkspaceRequiringVisit: (patientUuid: string, workspaceName: string) =>
    mockUseLaunchWorkspaceRequiringVisit(patientUuid, workspaceName),
}));

describe('ImmunizationOverview', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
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

  it('launches blank immunization form on Add via visit-requiring launcher without initialImmunization', async () => {
    const user = userEvent.setup();
    mockUseFhirFetchAll.mockReturnValueOnce({ data: mockImmunizationData });

    renderWithSwr(<ImmunizationsOverview {...testProps} />);
    await waitForLoadingToFinish();

    expect(mockUseLaunchWorkspaceRequiringVisit).toHaveBeenCalledWith(mockPatient.id, 'immunization-form-workspace');

    await user.click(screen.getByRole('button', { name: /add/i }));

    expect(mockLaunchFormCallback).toHaveBeenCalledTimes(1);
    expect(mockLaunchFormCallback).toHaveBeenCalledWith();
    expect(mockLaunchWorkspace2).toHaveBeenCalledWith('immunization-form-workspace', undefined, undefined, undefined);
  });

  it('launches blank immunization form from empty state without initialImmunization', async () => {
    const user = userEvent.setup();
    mockUseFhirFetchAll.mockReturnValueOnce({ data: [] });

    renderWithSwr(<ImmunizationsOverview {...testProps} />);
    await waitForLoadingToFinish();

    await user.click(screen.getByRole('button', { name: /record immunizations/i }));

    expect(mockLaunchFormCallback).toHaveBeenCalledTimes(1);
    expect(mockLaunchFormCallback).toHaveBeenCalledWith();
    expect(mockLaunchWorkspace2).toHaveBeenCalledWith('immunization-form-workspace', undefined, undefined, undefined);
  });
});
