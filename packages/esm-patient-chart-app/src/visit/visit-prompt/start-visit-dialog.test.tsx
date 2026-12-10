import React from 'react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { launchWorkspace2, navigate, usePatient } from '@openmrs/esm-framework';
import { mockPatient } from 'tools';
import StartVisitDialog from './start-visit-dialog.modal';

const defaultProps = {
  patientUuid: 'some-uuid',
  closeModal: vi.fn(),
  visitType: null,
};

const mockLaunchWorkspace = vi.mocked(launchWorkspace2);
const mockUsePatient = vi.mocked(usePatient);

describe('StartVisit', () => {
  beforeEach(() => {
    mockUsePatient.mockReturnValue({
      patient: null,
      patientUuid: null,
      isLoading: false,
      error: null,
    });
  });
  test('should launch start visit form', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const onVisitStarted = vi.fn();

    renderStartVisitDialog({ onCancel, onVisitStarted });

    expect(
      screen.getByText(
        `You can't add data to the patient chart without an active visit. Would you like to start a new visit?`,
      ),
    ).toBeInTheDocument();

    const startNewVisitButton = screen.getByRole('button', { name: /Start new visit/i });

    await user.click(startNewVisitButton);

    expect(mockLaunchWorkspace).toHaveBeenCalledWith(
      'start-visit-workspace-form',
      {
        openedFrom: 'patient-chart-start-visit',
        onVisitStarted,
      },
      expect.objectContaining({ visitContext: null }),
    );
    expect(onCancel).not.toHaveBeenCalled();
    expect(defaultProps.closeModal).toHaveBeenCalled();
  });

  test('should launch the start visit form with the patient window props when launching the patient chart', async () => {
    const user = userEvent.setup();
    mockLaunchWorkspace.mockClear();
    renderStartVisitDialog({ launchPatientChart: true });

    await user.click(screen.getByRole('button', { name: /Start new visit/i }));

    expect(mockLaunchWorkspace).toHaveBeenCalledWith(
      'start-visit-workspace-form',
      { openedFrom: 'patient-chart-start-visit' },
      expect.objectContaining({ patientUuid: 'some-uuid', visitContext: null }),
    );
    expect(navigate).toHaveBeenCalledWith({ to: expect.stringContaining('/patient/some-uuid/chart') });
    expect(defaultProps.closeModal).toHaveBeenCalled();
  });

  test.each([/cancel/i, /close/i])('should report cancellation using the %s button', async (name) => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    const closeModal = vi.fn();
    renderStartVisitDialog({ onCancel, closeModal });

    await user.click(screen.getByRole('button', { name }));

    expect(onCancel).toHaveBeenCalledOnce();
    expect(closeModal).not.toHaveBeenCalled();
  });

  test('should fall back to closing when no cancellation callback is supplied', async () => {
    const user = userEvent.setup();
    const closeModal = vi.fn();
    renderStartVisitDialog({ closeModal });

    await user.click(screen.getByRole('button', { name: /cancel/i }));

    expect(closeModal).toHaveBeenCalledOnce();
  });

  test('should prompt to add a past visit instead of starting a new visit when the patient is deceased', async () => {
    const user = userEvent.setup();
    const deceasedPatient = { ...mockPatient, deceasedDateTime: '2023-05-07T10:20:30Z' };
    mockUsePatient.mockReturnValueOnce({
      patient: deceasedPatient,
      patientUuid: deceasedPatient.id,
      isLoading: false,
      error: null,
    });

    renderStartVisitDialog({ patientUuid: deceasedPatient.id });

    expect(
      screen.getByText(
        'You cannot start a new visit for a deceased patient. Would you like to add a past visit instead?',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /start new visit/i })).not.toBeInTheDocument();

    const addPastVisitButton = screen.getByRole('button', { name: /add past visit/i });
    await user.click(addPastVisitButton);

    expect(mockLaunchWorkspace).toHaveBeenCalledWith(
      'start-visit-workspace-form',
      expect.objectContaining({ openedFrom: 'patient-chart-start-visit' }),
      expect.objectContaining({ patient: deceasedPatient, patientUuid: deceasedPatient.id, visitContext: null }),
    );
  });

  test('disables the primary button and avoids flashing Start new visit while patient is loading', () => {
    mockUsePatient.mockReturnValueOnce({
      patient: null,
      patientUuid: 'loading-patient-uuid',
      isLoading: true,
      error: null,
    });

    renderStartVisitDialog({ patientUuid: 'loading-patient-uuid' });

    expect(screen.queryByText(/Would you like to start a new visit\?/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /start new visit/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /loading/i })).toBeDisabled();
  });
});

function renderStartVisitDialog(props = {}) {
  render(<StartVisitDialog {...defaultProps} {...props} />);
}
