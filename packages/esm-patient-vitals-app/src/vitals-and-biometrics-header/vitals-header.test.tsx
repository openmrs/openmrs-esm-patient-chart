import React from 'react';
import i18n from 'i18next';
import type * as I18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import dayjs from 'dayjs';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { getDefaultsFromConfigSchema, NumericObservation, useConfig, useVisit } from '@openmrs/esm-framework';
import { mockPatient, getByTextWithMarkup, renderWithSwr, waitForLoadingToFinish } from 'tools';
import {
  formattedVitals,
  mockConceptUnits,
  mockOngoingVisitWithEncounters,
  mockVitalsConceptMetadata,
  mockVitalsConfig,
} from '__mocks__';
import enTranslations from '../../translations/en.json';
import { configSchema, type ConfigObject } from '../config-schema';
import { type PatientVitalsAndBiometrics, useVitalsAndBiometrics, useVitalsConceptMetadata } from '../common';
import VitalsHeader from './vitals-header.extension';

const testProps = {
  patientUuid: mockPatient.id,
  showRecordVitalsButton: true,
  visitContext: mockOngoingVisitWithEncounters,
  patient: mockPatient,
};

const mockUseConfig = vi.mocked(useConfig<ConfigObject>);
const mockUseVitalsAndBiometrics = vi.mocked(useVitalsAndBiometrics);
const mockNumericObservation = vi.mocked(NumericObservation);
const mockUseVitalsConceptMetadata = vi.mocked(useVitalsConceptMetadata);

const mockLaunchWorkspaceRequiringVisit = vi.fn();
const mockUseLaunchWorkspaceRequiringVisit = vi.fn().mockImplementation((name) => {
  return () => mockLaunchWorkspaceRequiringVisit(name);
});

vi.mock('@openmrs/esm-patient-common-lib', async () => {
  const originalModule = (await vi.importActual('@openmrs/esm-patient-common-lib')) as object;

  return {
    ...originalModule,
    useLaunchWorkspaceRequiringVisit: vi.fn().mockImplementation(() => mockUseLaunchWorkspaceRequiringVisit),
  };
});

vi.mock('../common/data.resource', async () => {
  const originalModule = (await vi.importActual('../common/data.resource')) as object;

  return {
    ...originalModule,
    useConceptUnits: vi.fn().mockImplementation(() => ({
      conceptUnits: mockConceptUnits,
      error: null,
      isLoading: false,
    })),
    useVitalsConceptMetadata: vi.fn(),
    useVitalsAndBiometrics: vi.fn(),
  };
});

// Use the real react-i18next (not the shared passthrough mock, which does not implement
// pluralization) so the overdue tag renders the actual plural forms from en.json. The alias
// only matches the bare "react-i18next" specifier, so resolving the absolute path bypasses it.
vi.mock('react-i18next', async () => {
  const { createRequire } = await import('node:module');
  return vi.importActual(createRequire(import.meta.url).resolve('react-i18next'));
});

// The @openmrs/esm-framework mock stubs `window.i18next`, but @openmrs/esm-translations registers
// an "initialized" hook that calls `window.i18next.loadNamespaces`. Point the global at the real
// instance (as the app shell does) so init does not crash.
window.i18next = i18n;

i18n.use(initReactI18next).init({
  lng: 'en',
  interpolation: { escapeValue: false },
  resources: { en: { translation: enTranslations } },
});

mockUseConfig.mockReturnValue({
  ...getDefaultsFromConfigSchema(configSchema),
  mockVitalsConfig,
} as ConfigObject);

describe('VitalsHeader', () => {
  beforeEach(() => {
    mockUseVitalsConceptMetadata.mockReturnValue(
      mockVitalsConceptMetadata as ReturnType<typeof useVitalsConceptMetadata>,
    );
  });

  it('renders an empty state view when there are no vitals data to show', async () => {
    mockUseVitalsAndBiometrics.mockReturnValue({
      data: [],
    } as ReturnType<typeof useVitalsAndBiometrics>);

    renderWithSwr(<VitalsHeader {...testProps} />);

    await waitForLoadingToFinish();

    expect(screen.getByText(/vitals and biometrics/i)).toBeInTheDocument();
    expect(screen.getByText(/no data has been recorded for this patient/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /record vitals/i })).toBeInTheDocument();
  });

  it('renders the most recently recorded values in the vitals header', async () => {
    mockUseVitalsAndBiometrics.mockReturnValue({
      data: [
        {
          id: '0',
          date: '2021-05-19T04:26:51.000Z',
          pulse: 76,
          temperature: 37,
          respiratoryRate: 12,
          diastolic: 89,
          systolic: 121,
          bmi: null,
          muac: 23,
          bloodPressureRenderInterpretation: 'normal',
        },
      ],
    } as ReturnType<typeof useVitalsAndBiometrics>);

    renderWithSwr(<VitalsHeader {...testProps} />);

    await waitForLoadingToFinish();

    expect(screen.getByText(/vitals and biometrics/i)).toBeInTheDocument();
    expect(screen.getByText(/19-May-2021/i)).toBeInTheDocument();
    expect(screen.getByText(/vitals history/i)).toBeInTheDocument();
    expect(screen.getByText(/record vitals/i)).toBeInTheDocument();

    expect(getByTextWithMarkup(/BP\s*121 \/ 89\s*mmHg/i)).toBeInTheDocument();
    expect(getByTextWithMarkup(/Temp\s*37\s*DEG C/i)).toBeInTheDocument();
    expect(getByTextWithMarkup(/Heart rate\s*76\s*beats\/min/i)).toBeInTheDocument();
    expect(getByTextWithMarkup(/SpO2\s*-\s*/i)).toBeInTheDocument();
    expect(getByTextWithMarkup(/R\. Rate\s*12\s*breaths\/min/i)).toBeInTheDocument();
    expect(getByTextWithMarkup(/Height\s*-\s*/i)).toBeInTheDocument();
    expect(getByTextWithMarkup(/BMI\s*-\s*/i)).toBeInTheDocument();
    expect(getByTextWithMarkup(/Weight\s*-\s*/i)).toBeInTheDocument();
    expect(getByTextWithMarkup(/MUAC\s*23\s*cm/i)).toBeInTheDocument();
    expect(getByTextWithMarkup(/these vitals are out of date/i)).toBeInTheDocument();
  });

  it('launches the vitals form when the `record vitals` button is clicked', async () => {
    const user = userEvent.setup();

    renderWithSwr(<VitalsHeader {...testProps} />);

    await waitForLoadingToFinish();

    const recordVitalsButton = screen.getByText(/Record vitals/i);

    await user.click(recordVitalsButton);

    expect(mockUseLaunchWorkspaceRequiringVisit).toHaveBeenCalledTimes(1);
  });

  it('displays correct overdue tag for vitals 5 days old', async () => {
    const fiveDaysAgo = dayjs().subtract(5, 'days').toISOString();
    const vitalsData = [
      {
        ...formattedVitals[0],
        date: fiveDaysAgo,
      },
    ];

    mockUseVitalsAndBiometrics.mockReturnValue({
      data: vitalsData,
    } as ReturnType<typeof useVitalsAndBiometrics>);

    renderWithSwr(<VitalsHeader {...testProps} />);

    await waitForLoadingToFinish();

    expect(getByTextWithMarkup(/These vitals are 5 days old/i)).toBeInTheDocument();
  });

  it.each([
    [7, /These vitals are 7 days old/i],
    [8, /These vitals are over one week old/i],
    [14, /These vitals are over one week old/i],
    [15, /These vitals are out of date/i],
  ])('displays correct overdue tag for vitals %i days old', async (daysAgo, expectedTag) => {
    mockUseVitalsAndBiometrics.mockReturnValue({
      data: [{ ...formattedVitals[0], date: dayjs().subtract(daysAgo, 'days').toISOString() }],
    } as ReturnType<typeof useVitalsAndBiometrics>);

    renderWithSwr(<VitalsHeader {...testProps} />);

    await waitForLoadingToFinish();

    expect(getByTextWithMarkup(expectedTag)).toBeInTheDocument();
  });

  it('does not flag normal values that lie within the provided reference ranges', async () => {
    const normalVitals = [
      {
        id: '0',
        date: '2021-05-19T04:26:51.000Z',
        pulse: 76,
        temperature: 37,
        respiratoryRate: 12,
        diastolic: 75, // Within normal range (60-80)
        systolic: 115, // Within normal range (90-120)
        bmi: null,
        muac: 23,
        bloodPressureRenderInterpretation: 'normal',
      },
    ];

    mockUseVitalsAndBiometrics.mockReturnValue({
      data: normalVitals,
    } as ReturnType<typeof useVitalsAndBiometrics>);

    renderWithSwr(<VitalsHeader {...testProps} />);

    await waitForLoadingToFinish();

    expect(screen.queryByTitle(/abnormal value/i)).not.toBeInTheDocument();
  });

  it('flags abnormal values that lie outside of the provided reference ranges', async () => {
    const abnormalVitals = [
      {
        id: '6f4ed885-2bc1-4ed4-92e5-3dddb9180f30',
        date: '2022-05-19T00:00:00.000Z',
        systolic: 165,
        diastolic: 150,
        bloodPressureRenderInterpretation: 'critically_high',
        pulse: 76,
        spo2: undefined,
        temperature: 37,
        respiratoryRate: 12,
      },
    ];

    mockUseVitalsAndBiometrics.mockReturnValue({
      data: abnormalVitals,
    } as ReturnType<typeof useVitalsAndBiometrics>);

    renderWithSwr(<VitalsHeader {...testProps} />);

    await waitForLoadingToFinish();

    const abnormalCalls = mockNumericObservation.mock.calls.filter(
      ([props]) => props.interpretation && props.interpretation !== 'normal',
    );
    expect(abnormalCalls.length).toBeGreaterThan(0);
  });

  it('should launch Form Entry vitals and biometrics form', async () => {
    const user = userEvent.setup();

    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(configSchema),
      vitals: { ...mockVitalsConfig.vitals, useFormEngine: true, formName: 'Triage' },
    } as ConfigObject);

    renderWithSwr(<VitalsHeader {...testProps} />);

    await waitForLoadingToFinish();

    const recordVitalsButton = screen.getByText(/Record vitals/i);

    await user.click(recordVitalsButton);

    expect(mockUseLaunchWorkspaceRequiringVisit).toHaveBeenCalledTimes(1);
  });

  it('should show links in vitals header by default', async () => {
    const fiveDaysAgo = dayjs().subtract(5, 'days').toISOString();
    const vitalsData = [
      {
        ...formattedVitals[0],
        date: fiveDaysAgo,
      },
    ];

    mockUseVitalsAndBiometrics.mockReturnValue({
      data: vitalsData,
    } as ReturnType<typeof useVitalsAndBiometrics>);
    renderWithSwr(<VitalsHeader {...testProps} />);

    await waitForLoadingToFinish();

    expect(screen.getByRole('link', { name: /vitals history/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^record vitals$/i })).toBeInTheDocument();
  });

  it('should show not links in vitals header when hideLinks is true', async () => {
    const fiveDaysAgo = dayjs().subtract(5, 'days').toISOString();
    const vitalsData = [
      {
        ...formattedVitals[0],
        date: fiveDaysAgo,
      },
    ];

    mockUseVitalsAndBiometrics.mockReturnValue({
      data: vitalsData,
    } as ReturnType<typeof useVitalsAndBiometrics>);
    renderWithSwr(<VitalsHeader {...{ ...testProps, hideLinks: true }} />);

    await waitForLoadingToFinish();

    expect(screen.queryByRole('link', { name: /vitals history/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /record vitals/i })).not.toBeInTheDocument();
  });

  it('uses backend interpretation without recalculating', async () => {
    // Pulse 240 would normally be calculated as "critically_high" (>= 230)
    // Temperature 41 would normally be calculated as "high" (> 37.5 but < 43)
    // SpO2 70 would normally be calculated as "critically_low" (< 95)
    // Respiratory Rate 5 would normally be calculated as "critically_low" (< 12)
    // Backend sends the interpretation for all vitals as "normal", except for Respiratory Rate which is "critically_low" (< 12)
    // It should use backend's interpretation and NOT recalculate
    const vitalsWithConflictingInterpretation: PatientVitalsAndBiometrics[] = [
      {
        id: '0',
        date: '2021-05-19T04:26:51.000Z',
        pulse: 240,
        temperature: 41,
        respiratoryRate: 5,
        diastolic: 145,
        systolic: 240,
        spo2: 70,
        diastolicRenderInterpretation: 'normal',
        systolicRenderInterpretation: 'normal',
        bloodPressureRenderInterpretation: 'normal',
        pulseRenderInterpretation: 'normal',
        temperatureRenderInterpretation: 'normal',
        respiratoryRateRenderInterpretation: 'critically_low',
        spo2RenderInterpretation: 'normal',
      },
    ];

    mockUseVitalsAndBiometrics.mockReturnValue({
      data: vitalsWithConflictingInterpretation,
    } as ReturnType<typeof useVitalsAndBiometrics>);

    renderWithSwr(<VitalsHeader {...testProps} />);

    await waitForLoadingToFinish();

    expect(getByTextWithMarkup(/BP\s*240 \/ 145\s*mmHg/i)).toBeInTheDocument();
    expect(getByTextWithMarkup(/Heart rate\s*240\s*beats\/min/i)).toBeInTheDocument();
    expect(getByTextWithMarkup(/Temp\s*41\s*DEG C/i)).toBeInTheDocument();
    expect(getByTextWithMarkup(/R\. Rate\s*5\s*breaths\/min/i)).toBeInTheDocument();
    expect(getByTextWithMarkup(/SpO2\s*70\s*/i)).toBeInTheDocument();

    const abnormalCalls = mockNumericObservation.mock.calls.filter(
      ([props]) => props.interpretation && props.interpretation !== 'normal',
    );
    expect(abnormalCalls).toHaveLength(1);
    expect(abnormalCalls[0][0].interpretation).toBe('critically_low');
  });

  it('resolves plural translation keys correctly', async () => {
    const { createInstance } = (await vi.importActual('i18next')) as typeof I18next;
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const translations = require('../../translations/en.json');
    const i18n = createInstance();

    await i18n.init({
      lng: 'en',
      resources: { en: { translation: translations } },
      interpolation: { escapeValue: false },
    });

    expect(i18n.t('hoursOldVitals', { count: 1 })).toContain('1 hour old');
    expect(i18n.t('hoursOldVitals', { count: 1 })).not.toContain('hours');
    expect(i18n.t('hoursOldVitals', { count: 5 })).toContain('5 hours old');
    expect(i18n.t('daysOldVitals', { count: 1 })).toContain('1 day old');
    expect(i18n.t('daysOldVitals', { count: 1 })).not.toContain('days');
    expect(i18n.t('daysOldVitals', { count: 5 })).toContain('5 days old');
  });

  it('passes conceptUuid for interpretation fallback when backend does not provide interpretation', async () => {
    // When backend does not provide interpretation, NumericObservation uses conceptUuid
    // to fetch reference ranges and calculate interpretation internally.
    const vitalsWithoutInterpretation: PatientVitalsAndBiometrics[] = [
      {
        id: '0',
        date: '2021-05-19T04:26:51.000Z',
        pulse: 240,
        temperature: 41,
        respiratoryRate: 5,
        diastolic: 145,
        systolic: 240,
        spo2: 70,
      },
    ];

    mockUseVitalsAndBiometrics.mockReturnValue({
      data: vitalsWithoutInterpretation,
    } as ReturnType<typeof useVitalsAndBiometrics>);

    renderWithSwr(<VitalsHeader {...testProps} />);

    await waitForLoadingToFinish();

    expect(getByTextWithMarkup(/BP\s*240 \/ 145\s*mmHg/i)).toBeInTheDocument();
    expect(getByTextWithMarkup(/Heart rate\s*240\s*beats\/min/i)).toBeInTheDocument();
    expect(getByTextWithMarkup(/Temp\s*41\s*DEG C/i)).toBeInTheDocument();
    expect(getByTextWithMarkup(/R\. Rate\s*5\s*breaths\/min/i)).toBeInTheDocument();
    expect(getByTextWithMarkup(/SpO2\s*70\s*/i)).toBeInTheDocument();

    // Vitals with no backend interpretation should have conceptUuid passed so
    // NumericObservation can fetch reference ranges and calculate interpretation
    const callsWithConceptUuid = mockNumericObservation.mock.calls.filter(([props]) => props.conceptUuid);
    expect(callsWithConceptUuid.length).toBeGreaterThanOrEqual(4);

    // Vitals without backend interpretation should not have interpretation set
    const callsWithoutBpAndWithoutInterpretation = mockNumericObservation.mock.calls.filter(
      ([props]) => props.conceptUuid && !props.interpretation,
    );
    expect(callsWithoutBpAndWithoutInterpretation.length).toBeGreaterThanOrEqual(4);
  });

  it('shows the reference ranges toggletip button when conceptRangeMap has entries', async () => {
    mockUseVitalsAndBiometrics.mockReturnValue({
      data: [formattedVitals[0]],
    } as ReturnType<typeof useVitalsAndBiometrics>);

    renderWithSwr(<VitalsHeader {...testProps} />);

    await waitForLoadingToFinish();

    expect(screen.getByRole('button', { name: /view normal ranges/i })).toBeInTheDocument();
  });

  it('hides the reference ranges toggletip button when conceptRangeMap is empty', async () => {
    mockUseVitalsConceptMetadata.mockReturnValue({
      ...mockVitalsConceptMetadata,
      conceptRangeMap: new Map(),
    } as ReturnType<typeof useVitalsConceptMetadata>);

    mockUseVitalsAndBiometrics.mockReturnValue({
      data: [formattedVitals[0]],
    } as ReturnType<typeof useVitalsAndBiometrics>);

    renderWithSwr(<VitalsHeader {...testProps} />);

    await waitForLoadingToFinish();

    expect(screen.queryByRole('button', { name: /view normal ranges/i })).not.toBeInTheDocument();
  });

  it('opens the reference ranges panel with correct content when the toggletip button is clicked', async () => {
    const user = userEvent.setup();

    mockUseVitalsConceptMetadata.mockReturnValue(
      mockVitalsConceptMetadata as ReturnType<typeof useVitalsConceptMetadata>,
    );

    mockUseVitalsAndBiometrics.mockReturnValue({
      data: [formattedVitals[0]],
    } as ReturnType<typeof useVitalsAndBiometrics>);

    renderWithSwr(<VitalsHeader {...testProps} />);

    await waitForLoadingToFinish();

    const toggletipButton = screen.getByRole('button', { name: /view normal ranges/i });
    await user.click(toggletipButton);

    expect(screen.getByText(/normal ranges/i)).toBeInTheDocument();
    // Assert on actual range values from mock data to confirm rows are populated
    expect(screen.getByText('90–120 / 60–80 mmHg')).toBeInTheDocument(); // BP range
    expect(screen.getByText('60–100 beats/min')).toBeInTheDocument(); // pulse range
  });

  it('hides BMI in vitals header when bmiMinimumAge is set and patient is under the minimum age', async () => {
    const minorPatient = {
      ...mockPatient,
      // Make patient minor
      birthDate: '2020-07-22',
    };

    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(configSchema),
      biometrics: {
        ...mockVitalsConfig.biometrics,
        bmiMinimumAge: 18,
      },
    } as ConfigObject);

    const someVitals: PatientVitalsAndBiometrics[] = [
      {
        id: '0',
        date: '2021-05-19T04:26:51.000Z',
        pulse: 76,
        temperature: 37,
        respiratoryRate: 12,
        diastolic: 89,
        systolic: 121,
        bmi: null,
        muac: 23,
        bloodPressureRenderInterpretation: 'normal',
      },
    ];

    mockUseVitalsAndBiometrics.mockReturnValue({
      data: someVitals,
    } as ReturnType<typeof useVitalsAndBiometrics>);

    renderWithSwr(<VitalsHeader {...testProps} patient={minorPatient} />);

    await waitForLoadingToFinish();

    // BMI should be hidden for minors when restriction is enabled
    expect(screen.queryByText(/BMI/i)).not.toBeInTheDocument();
  });
});
