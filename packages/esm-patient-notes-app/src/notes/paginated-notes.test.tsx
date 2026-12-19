import React from 'react';
import { describe, expect, test } from 'vitest';
import userEvent from '@testing-library/user-event';
import { render, screen, within } from '@testing-library/react';
import { type PatientNote } from '../types';
import PaginatedNotes from './paginated-notes.component';

const note = (id: string, encounterDate: string, diagnoses: string, encounterNote = ''): PatientNote => ({
  id,
  encounterDate,
  diagnoses,
  encounterNote,
  encounterNoteRecordedAt: encounterDate,
  encounterProvider: 'Jane Doe',
  encounterProviderRole: 'Clinician',
});

// Seven notes, so that the table has a second page, in no particular order
const notes = [
  note('3', '2024-04-01T10:00:00.000+0000', 'Fever'),
  note('1', '2024-06-01T10:00:00.000+0000', 'Malaria'),
  note('6', '2023-12-01T10:00:00.000+0000', 'Burn'),
  note('2', '2024-05-01T10:00:00.000+0000', 'Asthma'),
  note('7', '2023-11-01T10:00:00.000+0000', 'Headache', 'Headache for three days'),
  note('4', '2024-03-01T10:00:00.000+0000', 'Cough'),
  note('5', '2024-02-01T10:00:00.000+0000', 'Diabetes'),
];

const diagnoses = new Set(notes.map((n) => n.diagnoses));

const getDiagnosesShown = () =>
  screen
    .getAllByRole('cell')
    .map((cell) => cell.textContent)
    .filter((text) => diagnoses.has(text));

const renderNotes = () => render(<PaginatedNotes notes={notes} pageSize={5} pageUrl="" urlLabel="" />);

describe('PaginatedNotes', () => {
  test('sorts all of the notes by date, oldest first and then newest first', async () => {
    const user = userEvent.setup();
    renderNotes();

    expect(getDiagnosesShown()).toEqual(['Fever', 'Malaria', 'Burn', 'Asthma', 'Headache']);

    await user.click(screen.getByRole('button', { name: /date/i }));
    expect(getDiagnosesShown()).toEqual(['Headache', 'Burn', 'Diabetes', 'Cough', 'Fever']);

    await user.click(screen.getByRole('button', { name: /date/i }));
    expect(getDiagnosesShown()).toEqual(['Malaria', 'Asthma', 'Fever', 'Cough', 'Diabetes']);

    await user.click(screen.getByRole('button', { name: /date/i }));
    expect(getDiagnosesShown()).toEqual(['Fever', 'Malaria', 'Burn', 'Asthma', 'Headache']);
  });

  test('sorts all of the notes by diagnoses', async () => {
    const user = userEvent.setup();
    renderNotes();

    await user.click(screen.getByRole('button', { name: /diagnoses/i }));
    expect(getDiagnosesShown()).toEqual(['Asthma', 'Burn', 'Cough', 'Diabetes', 'Fever']);
  });

  test('shows the note of the row that is expanded after sorting', async () => {
    const user = userEvent.setup();
    renderNotes();

    await user.click(screen.getByRole('button', { name: /date/i }));
    const firstRow = screen.getAllByRole('row').find((row) => within(row).queryByText('Headache'));
    await user.click(within(firstRow).getByRole('button', { name: /expand current row/i }));

    expect(screen.getByText('Headache for three days')).toBeInTheDocument();
  });
});
