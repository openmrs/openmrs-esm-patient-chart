import React from 'react';
import { describe, it, expect, vi, type Mock } from 'vitest';
import { screen } from '@testing-library/react';
import { useFhirFetchAll } from '@openmrs/esm-framework';
import { ErrorState } from '@openmrs/esm-patient-common-lib';
import { mockFhirAllergyIntoleranceResponse } from '__mocks__';
import { mockPatient, renderWithSwr, waitForLoadingToFinish } from 'tools';
import AllergiesDetailedSummary from './allergies-detailed-summary.component';

const mockUseFhirFetchAll = useFhirFetchAll as Mock;
const mockAllergyResources = mockFhirAllergyIntoleranceResponse.entry.map((entry) => entry.resource);

const access = vi.hoisted(() => ({ canEditAllergies: false }));

// The framework mock renders UserHasAccess children unconditionally, so stand in
// for the real session check to exercise the guard in this component.
vi.mock('@openmrs/esm-framework', async () => ({
  ...((await vi.importActual('@openmrs/esm-framework')) as object),
  UserHasAccess: ({ privilege, children }: { privilege: string; children: React.ReactNode }) =>
    privilege === 'Edit Allergies' && !access.canEditAllergies ? null : children,
}));

describe('AllergiesDetailedSummary', () => {
  it('renders an empty state view if allergy data is unavailable', async () => {
    mockUseFhirFetchAll.mockReturnValueOnce({ data: [] });
    renderWithSwr(<AllergiesDetailedSummary patient={mockPatient} />);
    await waitForLoadingToFinish();

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /allergies/i })).toBeInTheDocument();
    expect(screen.getByText(/There are no allergy intolerances to display for this patient/i)).toBeInTheDocument();
    expect(screen.getByText(/Record allergy intolerances/i)).toBeInTheDocument();
  });

  it('renders an error state view if there was a problem fetching allergies data', async () => {
    const error = {
      message: 'You are not logged in',
      response: {
        status: 401,
        statusText: 'Unauthorized',
      },
    };
    mockUseFhirFetchAll.mockReturnValueOnce({ data: undefined, error });
    renderWithSwr(<AllergiesDetailedSummary patient={mockPatient} />);
    await waitForLoadingToFinish();

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(ErrorState).toHaveBeenCalledWith(expect.objectContaining({ error, headerTitle: 'Allergies' }), {});
  });

  it("renders a detailed summary of the patient's allergic reactions and their manifestations", async () => {
    mockUseFhirFetchAll.mockReturnValueOnce({ data: mockAllergyResources });
    renderWithSwr(<AllergiesDetailedSummary patient={mockPatient} />);
    await waitForLoadingToFinish();

    expect(screen.getByRole('heading', { name: /allergies/i })).toBeInTheDocument();

    const expectedColumnHeaders = [/allergen/i, /severity/i, /reaction/i, /comments/i];
    const expectedAllergies = [
      /ace inhibitors moderate anaphylaxis/i,
      /fish mild anaphylaxis, angioedema, fever, hives some comments/i,
      /penicillins severe angioedema, cough, diarrhea, mental status change, musculoskeletal pain patient allergies have been noted down/i,
      /morphine severe mental status change comments/i,
      /aspirin severe mental status change comments/i,
    ];

    expectedColumnHeaders.forEach((header) =>
      expect(screen.getByRole('columnheader', { name: new RegExp(header) })).toBeInTheDocument(),
    );

    expectedAllergies.forEach((allergy) =>
      expect(screen.getByRole('row', { name: new RegExp(allergy) })).toBeInTheDocument(),
    );
  });

  it("renders non-coded allergen name and non-coded allergic reaction name in the detailed summary of the patient's allergies", async () => {
    mockUseFhirFetchAll.mockReturnValueOnce({ data: mockAllergyResources });
    renderWithSwr(<AllergiesDetailedSummary patient={mockPatient} />);
    await waitForLoadingToFinish();

    expect(screen.getByRole('heading', { name: /allergies/i })).toBeInTheDocument();

    const expectedNonCodedAllergy = /non-coded allergen severe non-coded allergic reaction non coded allergic note/i;
    expect(screen.getByRole('row', { name: new RegExp(expectedNonCodedAllergy) })).toBeInTheDocument();
  });

  it('does not render edit or delete actions when the user cannot edit allergies', async () => {
    mockUseFhirFetchAll.mockReturnValueOnce({ data: mockAllergyResources });
    renderWithSwr(<AllergiesDetailedSummary patient={mockPatient} />);
    await waitForLoadingToFinish();

    expect(screen.getByRole('heading', { name: /allergies/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /edit or delete allergy/i })).not.toBeInTheDocument();
  });

  it('renders edit or delete actions when the user can edit allergies', async () => {
    access.canEditAllergies = true;
    mockUseFhirFetchAll.mockReturnValueOnce({ data: mockAllergyResources });
    renderWithSwr(<AllergiesDetailedSummary patient={mockPatient} />);
    await waitForLoadingToFinish();

    expect(screen.getAllByRole('button', { name: /edit or delete allergy/i }).length).toBeGreaterThan(0);
  });
});
