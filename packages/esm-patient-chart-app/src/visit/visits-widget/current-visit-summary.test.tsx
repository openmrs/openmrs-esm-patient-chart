import React from 'react';
import { vi, describe, expect, test, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { type AssignedExtension, getConfig, useAssignedExtensions } from '@openmrs/esm-framework';
import { mockPatient, waitForLoadingToFinish } from 'tools';
import { usePatientChartStore } from '@openmrs/esm-patient-common-lib';
import { moduleName } from '../../constants';
import CurrentVisitSummary from './current-visit-summary.extension';

const mockGetConfig = vi.mocked(getConfig);
const mockUseAssignedExtensions = vi.mocked(useAssignedExtensions);
const mockUsePatientChartStore = vi.mocked(usePatientChartStore);

vi.mock('@openmrs/esm-patient-common-lib', async () => ({
  ...((await vi.importActual('@openmrs/esm-patient-common-lib')) as object),
  usePatientChartStore: vi.fn(),
}));

const defaultVisitSummaryExtensions = [
  {
    id: 'visit-summary-timeline-panel',
    name: 'visit-summary-timeline-panel',
    moduleName,
    meta: { title: 'Timeline' },
    config: {},
  },
  {
    id: 'visit-summary-notes-panel',
    name: 'visit-summary-notes-panel',
    moduleName,
    meta: { title: 'Notes' },
    config: {},
  },
  {
    id: 'visit-summary-tests-panel',
    name: 'visit-summary-tests-panel',
    moduleName,
    meta: { title: 'Tests' },
    config: {},
  },
  {
    id: 'visit-summary-medications-panel',
    name: 'visit-summary-medications-panel',
    moduleName,
    meta: { title: 'Medications' },
    config: {},
  },
  {
    id: 'visit-summary-completed-forms-panel',
    name: 'visit-summary-completed-forms-panel',
    moduleName,
    meta: { title: 'Completed forms' },
    config: {},
  },
] as unknown as Array<AssignedExtension>;

beforeEach(() => {
  mockUseAssignedExtensions.mockReturnValue(defaultVisitSummaryExtensions);
});

describe('CurrentVisitSummary', () => {
  test('renders an empty state when there is no active visit', () => {
    mockUsePatientChartStore.mockReturnValue({
      patientUuid: mockPatient.id,
      patient: mockPatient,
      activeVisit: null,
      setPatient: vi.fn(),
      setActiveVisit: vi.fn(),
    });
    render(<CurrentVisitSummary patientUuid={mockPatient.id} />);
    expect(screen.getByText(/current visit/i)).toBeInTheDocument();
    expect(screen.getByText('There are no active visits to display for this patient')).toBeInTheDocument();
  });

  test('returns null when patientUuid does not match store patientUuid', () => {
    mockUsePatientChartStore.mockReturnValue({
      patientUuid: 'different-patient-id',
      patient: mockPatient,
      activeVisit: null,
      setPatient: vi.fn(),
      setActiveVisit: vi.fn(),
    });
    render(<CurrentVisitSummary patientUuid={mockPatient.id} />);
    expect(screen.queryByText(/current visit/i)).not.toBeInTheDocument();
  });

  test('renders a visit summary when visit context exists', async () => {
    mockGetConfig.mockResolvedValue({ htmlFormEntryForms: [] });
    mockUsePatientChartStore.mockReturnValue({
      patientUuid: mockPatient.id,
      patient: mockPatient,
      activeVisit: {
        uuid: 'some-uuid',
        display: 'Visit 1',
        startDatetime: '2021-03-23T10:00:00.000+0300',
        stopDatetime: null,
        location: {
          uuid: 'some-uuid',
          display: 'Location 1',
        },
        visitType: {
          uuid: 'some-uuid',
          display: 'Visit Type 1',
        },
        encounters: [],
        patient: {
          uuid: mockPatient.id,
          display: 'Test Patient',
        },
      },
      setPatient: vi.fn(),
      setActiveVisit: vi.fn(),
    });

    render(<CurrentVisitSummary patientUuid={mockPatient.id} />);

    await waitForLoadingToFinish();

    expect(screen.getByText(/current visit/i)).toBeInTheDocument();
    expect(screen.getByText('Diagnoses')).toBeInTheDocument();
    const buttonNames = ['Timeline', 'Notes', 'Tests', 'Medications', 'Completed forms'];
    buttonNames.forEach((buttonName) => {
      expect(screen.getByRole('tab', { name: buttonName })).toBeInTheDocument();
    });
  });
});
