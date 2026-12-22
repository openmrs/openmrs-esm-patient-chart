import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { getDefaultsFromConfigSchema, useConfig } from '@openmrs/esm-framework';
import { mockPatient } from 'tools';
import { type ChartConfig, esmPatientChartSchema } from '../config-schema';
import * as resource from './at-a-glance.resource';
import AtAGlance from './at-a-glance.extension';

vi.mock('./at-a-glance.resource');

const mockUseConfig = vi.mocked(useConfig<ChartConfig>);
const mocked = vi.mocked(resource);

const loaded = { error: undefined, isLoading: false };

function mockSummary(overrides: Partial<Record<keyof typeof resource, object>> = {}) {
  mocked.useLastVisit.mockReturnValue({
    ...loaded,
    lastVisit: {
      uuid: 'v1',
      startDatetime: '2026-11-02T09:00:00.000+0000',
      stopDatetime: null,
      visitType: { uuid: 'vt', display: 'Outpatient Visit' },
    } as never,
    ...overrides.useLastVisit,
  });
  mocked.useNextAppointment.mockReturnValue({
    ...loaded,
    // the appointments module sends epoch milliseconds
    nextAppointment: { uuid: 'a1', startDateTime: Date.UTC(2027, 0, 15, 8), service: { name: 'HIV Clinic' } },
    ...overrides.useNextAppointment,
  });
  mocked.useActiveConditions.mockReturnValue({
    ...loaded,
    conditions: ['Hypertension', 'Diabetes', 'Asthma', 'HIV'].map((display) => ({ id: display, display })),
    ...overrides.useActiveConditions,
  });
  mocked.useAllergyList.mockReturnValue({
    ...loaded,
    allergies: [
      { id: 'al1', display: 'Penicillin', severe: true },
      { id: 'al2', display: 'Peanuts', severe: false },
    ],
    ...overrides.useAllergyList,
  });
  mocked.useOutstandingLabOrders.mockReturnValue({
    ...loaded,
    labOrders: [{ id: 'o1', display: 'Viral load' }],
    ...overrides.useOutstandingLabOrders,
  });
  mocked.useRecentAdmissions.mockReturnValue({
    ...loaded,
    admissions: { count: 2, latest: '2026-08-10T12:00:00.000+0000' },
    ...overrides.useRecentAdmissions,
  });
}

const rowValue = (label: string) => screen.getByRole('definition', { name: label });

describe('AtAGlance', () => {
  beforeEach(() => {
    mockUseConfig.mockReturnValue(getDefaultsFromConfigSchema(esmPatientChartSchema) as ChartConfig);
  });

  it('summarizes the patient in one card', () => {
    mockSummary();
    render(<AtAGlance patientUuid={mockPatient.id} />);

    expect(screen.getByRole('heading', { name: 'At a glance' })).toBeInTheDocument();
    expect(rowValue('Last visit')).toHaveTextContent(/02-Nov-2026.*Outpatient Visit.*Ongoing/);
    expect(rowValue('Next appointment')).toHaveTextContent(/15-Jan-2027.*HIV Clinic/);
    expect(rowValue('Active conditions')).toHaveTextContent('Hypertension, Diabetes, Asthma +1 more');
    expect(rowValue('Allergies')).toHaveTextContent('Penicillin, Peanuts');
    expect(rowValue('Allergies')).toHaveTextContent('1 severe');
    expect(rowValue('Outstanding lab orders')).toHaveTextContent('Viral load');
    expect(rowValue('Recent admissions')).toHaveTextContent('2 in the last 12 months, most recently 10-Aug-2026');
  });

  it('names every severe allergy, even past the usual limit', () => {
    const allergy = (display: string, severe: boolean) => ({ id: display, display, severe });
    mockSummary({
      useAllergyList: {
        allergies: [
          allergy('Penicillin', true),
          allergy('Sulfonamides', true),
          allergy('Aspirin', true),
          allergy('Latex', true),
          allergy('Peanuts', false),
          allergy('Dust', false),
        ],
      },
    });
    render(<AtAGlance patientUuid={mockPatient.id} />);

    expect(rowValue('Allergies')).toHaveTextContent('Penicillin, Sulfonamides, Aspirin, Latex +2 more');
    expect(rowValue('Allergies')).toHaveTextContent('4 severe');
  });

  it('says plainly when there is nothing to show', () => {
    mockSummary({
      useLastVisit: { lastVisit: null },
      useNextAppointment: { nextAppointment: null },
      useActiveConditions: { conditions: [] },
      useAllergyList: { allergies: [] },
      useOutstandingLabOrders: { labOrders: [] },
      useRecentAdmissions: { admissions: { count: 0, latest: null } },
    });
    render(<AtAGlance patientUuid={mockPatient.id} />);

    expect(rowValue('Last visit')).toHaveTextContent('No visits recorded');
    expect(rowValue('Next appointment')).toHaveTextContent('None scheduled');
    expect(rowValue('Active conditions')).toHaveTextContent('None recorded');
    expect(rowValue('Allergies')).toHaveTextContent('None recorded');
    expect(rowValue('Outstanding lab orders')).toHaveTextContent('None');
    expect(rowValue('Recent admissions')).toHaveTextContent('None in the last 12 months');
  });

  it('shows an unreadable or missing date as unknown in its own row, and the rest of the card as usual', () => {
    mockSummary({
      useLastVisit: {
        lastVisit: {
          uuid: 'v1',
          startDatetime: 'not a date',
          stopDatetime: null,
          visitType: { display: 'Outpatient Visit' },
        },
      },
      useNextAppointment: { nextAppointment: { uuid: 'a1', startDateTime: null, service: { name: 'HIV Clinic' } } },
      useRecentAdmissions: { admissions: { count: 2, latest: 'garbage' } },
    });
    render(<AtAGlance patientUuid={mockPatient.id} />);

    expect(rowValue('Last visit')).toHaveTextContent(/Unknown date.*Outpatient Visit/);
    expect(rowValue('Next appointment')).toHaveTextContent(/Unknown date.*HIV Clinic/);
    expect(rowValue('Recent admissions')).toHaveTextContent(/^2 in the last 12 months$/);
    expect(rowValue('Allergies')).toHaveTextContent('Penicillin');
  });

  it('reads OpenMRS timestamps whose offset has no colon', () => {
    mockSummary({
      useLastVisit: {
        lastVisit: {
          uuid: 'v1',
          startDatetime: '2026-11-02T23:30:00.000-0500',
          stopDatetime: '2026-11-03T01:00:00.000-0500',
        },
      },
    });
    render(<AtAGlance patientUuid={mockPatient.id} />);

    expect(rowValue('Last visit')).not.toHaveTextContent('Unknown date');
    expect(rowValue('Last visit')).toHaveTextContent(/\d{2}-Nov-2026/);
  });

  it('shows the rest of the card when one source fails, such as a server without appointments', () => {
    mockSummary({ useNextAppointment: { nextAppointment: null, error: new Error('Not Found') } });
    render(<AtAGlance patientUuid={mockPatient.id} />);

    expect(rowValue('Next appointment')).toHaveTextContent('Not available');
    expect(rowValue('Last visit')).toHaveTextContent('Outpatient Visit');
    expect(rowValue('Active conditions')).toHaveTextContent('Hypertension');
  });

  it('shows a placeholder only for rows still loading', () => {
    mockSummary({ useActiveConditions: { conditions: null, isLoading: true } });
    render(<AtAGlance patientUuid={mockPatient.id} />);

    expect(rowValue('Active conditions')).toHaveAttribute('aria-busy', 'true');
    expect(rowValue('Active conditions')).not.toHaveTextContent(/\w/);
    expect(rowValue('Allergies')).toHaveTextContent('Penicillin');
  });
});
