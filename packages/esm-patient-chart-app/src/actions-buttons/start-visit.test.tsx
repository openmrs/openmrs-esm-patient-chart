import React from 'react';
import { vi, describe, it, expect } from 'vitest';
import userEvent from '@testing-library/user-event';
import { render, screen } from '@testing-library/react';
import { launchWorkspace2 } from '@openmrs/esm-framework';
import { mockPatient } from 'tools';
import StartVisitOverflowMenuItem from './start-visit.component';
import { object } from 'zod';

const mockLaunchWorkspace = vi.mocked(launchWorkspace2);

describe('StartVisitOverflowMenuItem', () => {
  it('should launch the start visit form', async () => {
    const user = userEvent.setup();

    render(<StartVisitOverflowMenuItem patient={mockPatient} />);

    const startVisitButton = screen.getByRole('menuitem', { name: /add visit/i });
    expect(startVisitButton).toBeInTheDocument();

    await user.click(startVisitButton);
    expect(mockLaunchWorkspace).toHaveBeenCalledTimes(1);
    expect(mockLaunchWorkspace).toHaveBeenCalledWith(
      'start-visit-workspace-form',
      { openedFrom: 'patient-chart-start-visit' },
      expect.objectContaining({ patient: mockPatient, patientUuid: mockPatient.id, visitContext: null }),
      expect.objectContaining({ patient: mockPatient, patientUuid: mockPatient.id }),
    );
  });

  it('should show Add past visit button for a deceased patient and launch the visit form', async () => {
    const user = userEvent.setup();
    const deceasedPatient = {
      ...mockPatient,
      deceasedDateTime: '2023-05-07T10:20:30Z',
    };

    render(<StartVisitOverflowMenuItem patient={deceasedPatient} />);

    expect(screen.queryByRole('menuitem', { name: /^add visit$/i })).not.toBeInTheDocument();
    const addPastVisitButton = screen.getByRole('menuitem', { name: /add past visit/i });
    expect(addPastVisitButton).toBeInTheDocument();

    await user.click(addPastVisitButton);
    expect(mockLaunchWorkspace).toHaveBeenCalledWith(
      'start-visit-workspace-form',
      { openedFrom: 'patient-chart-start-visit' },
      expect.objectContaining({ patient: deceasedPatient, patientUuid: deceasedPatient.id, visitContext: null }),
      expect.objectContaining({ patient: deceasedPatient, patientUuid: deceasedPatient.id }),
    );
  });
});
