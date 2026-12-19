import React from 'react';
import { describe, it, expect, beforeEach, vi, type Mock } from 'vitest';
import { screen } from '@testing-library/react';
import { useFhirFetchAll, userHasAccess, useSession } from '@openmrs/esm-framework';
import { ErrorState } from '@openmrs/esm-patient-common-lib';
import { mockFhirAllergyIntoleranceResponse, mockSessionDataResponse } from '__mocks__';
import { mockPatient, renderWithSwr, waitForLoadingToFinish } from 'tools';
import AllergiesDetailedSummary from './allergies-detailed-summary.component';

const mockUseFhirFetchAll = useFhirFetchAll as Mock;
const mockUseSession = vi.mocked(useSession);
const mockUserHasAccess = vi.mocked(userHasAccess);
const mockAllergyResources = mockFhirAllergyIntoleranceResponse.entry.map((entry) => entry.resource);

describe('AllergiesDetailedSummary', () => {
  beforeEach(() => {
    mockUseSession.mockReturnValue(mockSessionDataResponse.data as any);
    mockUserHasAccess.mockReturnValue(true);
  });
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

  it('hides write actions for users without Add or Edit Allergies privileges', async () => {
    mockUserHasAccess.mockReturnValue(false);
    mockUseFhirFetchAll.mockReturnValueOnce({ data: mockAllergyResources });

    renderWithSwr(<AllergiesDetailedSummary patient={mockPatient} />);
    await waitForLoadingToFinish();

    expect(screen.queryByRole('button', { name: /add/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /edit or delete allergy/i })).not.toBeInTheDocument();

    mockUseFhirFetchAll.mockReturnValueOnce({ data: [] });
    renderWithSwr(<AllergiesDetailedSummary patient={mockPatient} />);
    await waitForLoadingToFinish();

    expect(screen.queryByText(/Record allergy intolerances/i)).not.toBeInTheDocument();
  });

  it('allows adding but hides edit/delete menu for users with only Add Allergies privilege', async () => {
    mockUserHasAccess.mockImplementation((privilege) => privilege === 'Add Allergies');
    mockUseFhirFetchAll.mockReturnValueOnce({ data: mockAllergyResources });

    renderWithSwr(<AllergiesDetailedSummary patient={mockPatient} />);
    await waitForLoadingToFinish();

    expect(screen.getByRole('button', { name: /add/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /edit or delete allergy/i })).not.toBeInTheDocument();
  });

  it('allows adding and editing for users with only Edit Allergies privilege', async () => {
    mockUserHasAccess.mockImplementation((privilege) => privilege === 'Edit Allergies');
    mockUseFhirFetchAll.mockReturnValueOnce({ data: mockAllergyResources });

    renderWithSwr(<AllergiesDetailedSummary patient={mockPatient} />);
    await waitForLoadingToFinish();

    expect(screen.getByRole('button', { name: /add/i })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /edit or delete allergy/i }).length).toBeGreaterThan(0);
  });
});
