import React from 'react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import userEvent from '@testing-library/user-event';
import { render, screen, waitFor } from '@testing-library/react';
import { launchWorkspace2, showModal, useLayoutType, userHasAccess, useSession } from '@openmrs/esm-framework';
import { mockSessionDataResponse } from '__mocks__';
import { mockPatient } from 'tools';
import { ProgramsActionMenu } from './programs-action-menu.component';

const mockShowModal = vi.mocked(showModal);
const mockUseLayoutType = vi.mocked(useLayoutType);
const mockLaunchWorkspace = vi.mocked(launchWorkspace2);
const mockUseSession = vi.mocked(useSession);
const mockUserHasAccess = vi.mocked(userHasAccess);

const testProps = {
  programEnrollmentId: '123',
  patientUuid: mockPatient.id,
};

const renderProgramActionsMenu = () => {
  return render(
    <ProgramsActionMenu patientUuid={testProps.patientUuid} programEnrollmentId={testProps.programEnrollmentId} />,
  );
};

describe('ProgramActionsMenu', () => {
  beforeEach(() => {
    mockUseLayoutType.mockReturnValue('small-desktop'); // or 'large-desktop' or 'tablet'
    mockUseSession.mockReturnValue(mockSessionDataResponse.data as unknown as ReturnType<typeof useSession>);
    mockUserHasAccess.mockReturnValue(true);
  });

  it('renders an overflow menu with edit and delete actions', async () => {
    const user = userEvent.setup();
    renderProgramActionsMenu();

    const overflowMenuButton = screen.getByRole('button', { name: /edit or delete program/i });
    await user.click(overflowMenuButton);

    await waitFor(() => {
      expect(screen.getByText('Edit')).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(screen.getByText('Delete')).toBeInTheDocument();
    });
  });

  it('launches edit program form when edit button is clicked', async () => {
    const user = userEvent.setup();
    renderProgramActionsMenu();
    await user.click(screen.getByRole('button'));
    await user.click(screen.getByText('Edit'));

    expect(mockLaunchWorkspace).toHaveBeenCalledWith('programs-form-workspace', {
      programEnrollmentId: testProps.programEnrollmentId,
      workspaceTitle: 'Edit program enrollment',
    });
  });

  it('launches delete program dialog when delete option is clicked', async () => {
    const user = userEvent.setup();
    renderProgramActionsMenu();

    await user.click(screen.getByRole('button'));
    await user.click(screen.getByText('Delete'));

    expect(mockShowModal).toHaveBeenCalledWith('program-delete-confirmation-modal', {
      closeDeleteModal: expect.any(Function),
      patientUuid: testProps.patientUuid,
      programEnrollmentId: testProps.programEnrollmentId,
      size: 'sm',
    });
  });

  it('renders nothing for users without the Edit or Delete Patient Programs privileges', () => {
    mockUserHasAccess.mockReturnValue(false);

    const { container } = renderProgramActionsMenu();

    expect(container).toBeEmptyDOMElement();
  });

  it('only shows the edit action to users who can edit but not delete programs', async () => {
    const user = userEvent.setup();
    mockUserHasAccess.mockImplementation((privilege) => privilege === 'Edit Patient Programs');

    renderProgramActionsMenu();
    await user.click(screen.getByRole('button', { name: /edit or delete program/i }));

    expect(screen.getByText('Edit')).toBeInTheDocument();
    expect(screen.queryByText('Delete')).not.toBeInTheDocument();
  });

  it('only shows the delete action to users who can delete but not edit programs', async () => {
    const user = userEvent.setup();
    mockUserHasAccess.mockImplementation((privilege) => privilege === 'Delete Patient Programs');

    renderProgramActionsMenu();
    await user.click(screen.getByRole('button', { name: /edit or delete program/i }));

    expect(screen.getByText('Delete')).toBeInTheDocument();
    expect(screen.queryByText('Edit')).not.toBeInTheDocument();
  });
});
