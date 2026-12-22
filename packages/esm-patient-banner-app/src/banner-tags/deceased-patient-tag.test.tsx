import React from 'react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { mockPatient } from 'tools';
import { mockDeceasedPatient } from '__mocks__';
import { useCauseOfDeath } from '../hooks/useCauseOfDeath';
import DeceasedPatientBannerTag from './deceased-patient-tag.extension';

vi.mock('../hooks/useCauseOfDeath', () => ({
  useCauseOfDeath: vi.fn(),
}));

const mockUseCauseOfDeath = vi.mocked(useCauseOfDeath);

describe('DeceasedPatientTag', () => {
  beforeEach(() => {
    mockUseCauseOfDeath.mockReturnValue({ causeOfDeath: undefined, nonCodedCauseOfDeath: undefined, error: undefined });
  });

  it('does not render Deceased tag for patients who are still alive', () => {
    const patient = { ...mockPatient, deceasedDateTime: '' };
    render(<DeceasedPatientBannerTag patient={patient} />);
    expect(screen.queryByRole('tooltip', { name: / 04-Apr-1972, 12:00\s+AM/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Deceased/ })).not.toBeInTheDocument();
  });

  it('renders a deceased tag in the patient banner for patients who died', () => {
    render(<DeceasedPatientBannerTag patient={mockDeceasedPatient} />);

    expect(screen.getByRole('tooltip', { name: / 04-Apr-1972, 12:00\s+AM/i }));
    expect(screen.getByRole('button', { name: /Deceased/ })).toBeInTheDocument();
  });

  it('shows the death date and the cause of death in the tooltip', () => {
    mockUseCauseOfDeath.mockReturnValue({
      causeOfDeath: 'Pneumonia',
      nonCodedCauseOfDeath: undefined,
      error: undefined,
    });
    render(<DeceasedPatientBannerTag patient={mockDeceasedPatient} />);

    expect(screen.getByRole('tooltip')).toHaveTextContent(/04-Apr-1972, 12:00\s+AM from Pneumonia/);
  });

  it('renders a deceased tag without a date for patients marked deceased without a death date', () => {
    // The FHIR API sends deceasedBoolean: true and no deceasedDateTime for these patients.
    const patient = { ...mockPatient, deceasedBoolean: true };
    render(<DeceasedPatientBannerTag patient={patient} />);

    expect(screen.getByRole('button', { name: /Deceased/ })).toBeInTheDocument();
    expect(screen.getByRole('tooltip')).toHaveTextContent(/^Deceased$/);
  });

  it('shows only the cause of death for patients marked deceased without a death date', () => {
    mockUseCauseOfDeath.mockReturnValue({
      causeOfDeath: 'Pneumonia',
      nonCodedCauseOfDeath: undefined,
      error: undefined,
    });
    const patient = { ...mockPatient, deceasedBoolean: true };
    render(<DeceasedPatientBannerTag patient={patient} />);

    const tooltip = screen.getByRole('tooltip');
    expect(within(tooltip).getByText('Pneumonia')).toBeInTheDocument();
    expect(tooltip).not.toHaveTextContent(/from/);
  });
});
