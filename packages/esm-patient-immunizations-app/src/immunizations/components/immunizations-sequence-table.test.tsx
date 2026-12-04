import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { render, screen, within } from '@testing-library/react';
import { type ImmunizationGrouped } from '../../types';
import SequenceTable from './immunizations-sequence-table.component';

const originalTimezone = process.env.TZ;

function immunizationWithDose(expirationDate: string): ImmunizationGrouped {
  return {
    vaccineName: 'Polio vaccination, oral',
    vaccineUuid: '783AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    sequences: [],
    existingDoses: [
      {
        immunizationObsUuid: 'immunization-uuid',
        visitUuid: 'visit-uuid',
        doseNumber: 1,
        occurrenceDateTime: '2026-11-17T09:00:00+00:00',
        nextDoseDate: null,
        expirationDate,
        lotNumber: '12334',
        manufacturer: 'Red',
        note: [],
      },
    ],
  };
}

function renderSequenceTable(expirationDate: string, launchPatientImmunizationForm = vi.fn()) {
  render(
    <SequenceTable
      immunizationsByVaccine={immunizationWithDose(expirationDate)}
      launchPatientImmunizationForm={launchPatientImmunizationForm}
      patientUuid="patient-uuid"
    />,
  );
}

function expirationDateCell() {
  const headers = screen.getAllByRole('columnheader').map((header) => header.textContent);
  const [, doseRow] = screen.getAllByRole('row');
  return within(doseRow).getAllByRole('cell')[headers.indexOf('Expiration date')];
}

describe('SequenceTable', () => {
  afterEach(() => {
    process.env.TZ = originalTimezone;
  });

  it('shows the recorded expiration date in timezones behind UTC', () => {
    process.env.TZ = 'America/Los_Angeles';

    renderSequenceTable('2026-11-30');

    expect(expirationDateCell()).toHaveTextContent(/30.Nov.2026/);
  });

  it('shows the recorded expiration date in timezones ahead of UTC', () => {
    process.env.TZ = 'Asia/Kolkata';

    renderSequenceTable('2026-11-30');

    expect(expirationDateCell()).toHaveTextContent(/30.Nov.2026/);
  });

  it('shows a placeholder when the dose has no expiration date', () => {
    renderSequenceTable(null);

    expect(expirationDateCell()).toHaveTextContent('--');
  });

  it('passes dose details including immunizationId and visitId when clicking Edit', async () => {
    const user = userEvent.setup();
    const launchPatientImmunizationForm = vi.fn();
    renderSequenceTable('2026-11-30', launchPatientImmunizationForm);

    await user.click(screen.getByRole('button', { name: /edit/i }));

    expect(launchPatientImmunizationForm).toHaveBeenCalledTimes(1);
    expect(launchPatientImmunizationForm).toHaveBeenCalledWith({
      vaccineUuid: '783AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      immunizationId: 'immunization-uuid',
      vaccinationDate: '2026-11-17T09:00:00+00:00',
      doseNumber: 1,
      nextDoseDate: null,
      note: undefined,
      expirationDate: '2026-11-30',
      lotNumber: '12334',
      manufacturer: 'Red',
      visitId: 'visit-uuid',
    });
  });
});
