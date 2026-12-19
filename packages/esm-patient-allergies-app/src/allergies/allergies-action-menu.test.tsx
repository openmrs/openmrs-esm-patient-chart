import React from 'react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import userEvent from '@testing-library/user-event';
import { render, screen } from '@testing-library/react';
import { launchWorkspace2, showModal, useLayoutType, userHasAccess, useSession } from '@openmrs/esm-framework';
import { mockSessionDataResponse } from '__mocks__';
import { type Allergy } from '../types';
import { AllergiesActionMenu } from './allergies-action-menu.component';

const mockUseSession = vi.mocked(useSession);
const mockUserHasAccess = vi.mocked(userHasAccess);
const mockLaunchWorkspace2 = vi.mocked(launchWorkspace2);
const mockShowModal = vi.mocked(showModal);
const mockUseLayoutType = vi.mocked(useLayoutType);

const mockAllergy: Allergy = {
  id: 'allergy-1',
  clinicalStatus: 'Active',
  criticality: 'high',
  display: 'Penicillins',
  recordedDate: '2024-01-01',
  recordedBy: 'Test User',
  recorderType: 'Practitioner',
  note: '',
  reactionToSubstance: 'Penicillins',
  reactionManifestations: ['Hives'],
  reactionSeverity: 'severe',
  lastUpdated: '2024-01-01',
};

const renderAllergiesActionMenu = () => {
  return render(<AllergiesActionMenu allergy={mockAllergy} patientUuid="patient-uuid" />);
};

describe('AllergiesActionMenu', () => {
  beforeEach(() => {
    mockUseSession.mockReturnValue(mockSessionDataResponse.data as any);
    mockUserHasAccess.mockReturnValue(true);
    mockUseLayoutType.mockReturnValue('small-desktop');
  });

  it('renders edit and delete actions for users with the Edit Allergies privilege', async () => {
    const user = userEvent.setup();
    renderAllergiesActionMenu();

    await user.click(screen.getByRole('button', { name: /edit or delete allergy/i }));
    await user.click(screen.getByText('Edit'));

    expect(mockLaunchWorkspace2).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: /edit or delete allergy/i }));
    await user.click(screen.getByText('Delete'));

    expect(mockShowModal).toHaveBeenCalledWith(
      'delete-allergy-modal',
      expect.objectContaining({
        allergyId: 'allergy-1',
        patientUuid: 'patient-uuid',
      }),
    );
  });

  it('renders nothing for users without the Edit Allergies privilege', () => {
    mockUserHasAccess.mockReturnValue(false);

    const { container } = renderAllergiesActionMenu();

    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('renders nothing for users with only the Add Allergies privilege', () => {
    mockUserHasAccess.mockImplementation((privilege) => privilege === 'Add Allergies');

    const { container } = renderAllergiesActionMenu();

    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
