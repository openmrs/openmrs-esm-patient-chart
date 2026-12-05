import React from 'react';
import { beforeEach, describe, it, expect, vi, type Mock } from 'vitest';
import { screen } from '@testing-library/react';
import { useFhirFetchAll } from '@openmrs/esm-framework';
import { ErrorState } from '@openmrs/esm-patient-common-lib';
import { mockFhirAllergyIntoleranceResponse } from '__mocks__';
import { mockPatient, patientChartBasePath, renderWithSwr, waitForLoadingToFinish } from 'tools';
import AllergiesOverview from './allergies-overview.component';

const mockUseFhirFetchAll = useFhirFetchAll as Mock;
const mockAllergyResources = mockFhirAllergyIntoleranceResponse.entry.map((entry) => entry.resource);

const access = vi.hoisted(() => ({ canAddAllergies: false }));

// The framework mock renders UserHasAccess children unconditionally, so stand in
// for the real session check to exercise the guard in this component.
vi.mock('@openmrs/esm-framework', async () => ({
  ...((await vi.importActual('@openmrs/esm-framework')) as object),
  UserHasAccess: ({ privilege, children }: { privilege: string; children: React.ReactNode }) =>
    privilege === 'Add Allergies' && !access.canAddAllergies ? null : children,
}));

beforeEach(() => {
  access.canAddAllergies = false;
});

describe('AllergiesOverview', () => {
  it('renders an empty state view if allergy data is unavailable', async () => {
    // What useFhirFetchAll returns for a FHIR bundle with no results (no `entry` field).
    mockUseFhirFetchAll.mockReturnValueOnce({ data: [undefined] });
    renderWithSwr(<AllergiesOverview patient={mockPatient} basePath={patientChartBasePath} />);

    await waitForLoadingToFinish();

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /allergies/i })).toBeInTheDocument();
    expect(screen.getByText(/There are no allergy intolerances to display for this patient/i)).toBeInTheDocument();
    expect(screen.getByText(/Record allergy intolerances/i)).toBeInTheDocument();
  });

  it('renders an error state view if there is a problem fetching allergies data', async () => {
    const error = {
      message: 'You are not logged in',
      response: {
        status: 401,
        statusText: 'Unauthorized',
      },
    };
    mockUseFhirFetchAll.mockReturnValueOnce({ data: undefined, error });
    renderWithSwr(<AllergiesOverview patient={mockPatient} basePath={patientChartBasePath} />);

    await waitForLoadingToFinish();

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(ErrorState).toHaveBeenCalledWith(expect.objectContaining({ error, headerTitle: 'Allergies' }), {});
  });

  it('renders an error state view instead of loading forever if a later page of allergies fails', async () => {
    const error = new Error('Failed to fetch the second page');
    // useFhirFetchAll keeps reporting that it is loading when a page after the first one fails.
    mockUseFhirFetchAll.mockReturnValueOnce({ data: undefined, error, isLoading: true });
    renderWithSwr(<AllergiesOverview patient={mockPatient} basePath={patientChartBasePath} />);

    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(ErrorState).toHaveBeenCalledWith(expect.objectContaining({ error, headerTitle: 'Allergies' }), {});
  });

  it("renders an overview of the patient's allergic reactions and their manifestations", async () => {
    mockUseFhirFetchAll.mockReturnValueOnce({ data: mockAllergyResources });

    renderWithSwr(<AllergiesOverview patient={mockPatient} basePath={patientChartBasePath} />);

    await waitForLoadingToFinish();

    expect(screen.getByRole('heading', { name: /allergies/i })).toBeInTheDocument();

    const expectedColumnHeaders = [/name/, /reactions/];
    const expectedAllergies = [
      /non-coded allergen non-coded allergic reaction \(severe\)/,
      /ace inhibitors anaphylaxis \(moderate\)/,
      /fish anaphylaxis, angioedema, fever, hives \(mild\)/,
      /penicillins angioedema, cough, diarrhea, mental status change, musculoskeletal pain \(severe\)/,
      /morphine mental status change \(severe\)/,
    ];

    expect(screen.getByRole('heading', { name: /allergies/i })).toBeInTheDocument();
    expectedColumnHeaders.forEach((header) => {
      expect(screen.getByRole('columnheader', { name: new RegExp(header, 'i') })).toBeInTheDocument();
    });
    expectedAllergies.forEach((allergy) => {
      expect(screen.getByRole('row', { name: new RegExp(allergy, 'i') })).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /previous page/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /next page/i })).toBeInTheDocument();
  });

  it('does not render the add button when the user cannot add allergies', async () => {
    mockUseFhirFetchAll.mockReturnValueOnce({ data: mockAllergyResources });

    renderWithSwr(<AllergiesOverview patient={mockPatient} basePath={patientChartBasePath} />);

    await waitForLoadingToFinish();

    expect(screen.getByRole('heading', { name: /allergies/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /add/i })).not.toBeInTheDocument();
  });

  it('renders the add button when the user can add allergies', async () => {
    access.canAddAllergies = true;
    mockUseFhirFetchAll.mockReturnValueOnce({ data: mockAllergyResources });

    renderWithSwr(<AllergiesOverview patient={mockPatient} basePath={patientChartBasePath} />);

    await waitForLoadingToFinish();

    expect(screen.getByRole('button', { name: /add/i })).toBeInTheDocument();
  });
});
