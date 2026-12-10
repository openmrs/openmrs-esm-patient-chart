import React from 'react';
import { vi, describe, it, expect, beforeEach, afterAll } from 'vitest';
import userEvent from '@testing-library/user-event';
import { fireEvent, render, screen } from '@testing-library/react';
import { getDefaultsFromConfigSchema, showSnackbar, useConfig } from '@openmrs/esm-framework';
import { esmPatientChartSchema, type ChartConfig } from '../config-schema';
import { mockPatient } from 'tools';
import { markPatientDeceased, useCausesOfDeath } from '../data.resource';
import MarkPatientDeceasedForm from './mark-patient-deceased-form.workspace';
import { type PatientWorkspace2DefinitionProps } from '@openmrs/esm-patient-common-lib/src';

const mockMarkPatientDeceased = vi.mocked(markPatientDeceased);
const mockUseCausesOfDeath = vi.mocked(useCausesOfDeath);
const mockUseConfig = vi.mocked(useConfig<ChartConfig>);
const mockShowSnackbar = vi.mocked(showSnackbar);
const mockCloseWorkspace = vi.fn();

vi.mock('../data.resource', () => ({
  markPatientDeceased: vi.fn().mockResolvedValue({}),
  useCausesOfDeath: vi.fn(),
}));

describe('MarkPatientDeceasedForm', () => {
  const freeTextFieldConceptUuid = '1234e218-6c8a-4ca3-8edb-9f6d9c8c8c7f';

  const defaultProps: PatientWorkspace2DefinitionProps<{}, {}> = {
    closeWorkspace: mockCloseWorkspace,
    workspaceName: null,
    launchChildWorkspace: vi.fn(),
    windowProps: {},
    workspaceProps: {},
    groupProps: {
      showPatientBanner: 'tabletOnly',
      patientUuid: mockPatient.id,
      patient: mockPatient,
      activeVisit: null,
    },
    windowName: '',
    isRootWorkspace: false,
    showActionMenu: true,
  };

  const codedCausesOfDeath = [
    {
      display: 'Traumatic injury',
      uuid: '8b64f45e-1d5f-4894-b77c-4e1d840e2c99',
      name: 'Traumatic injury',
    },
    {
      display: 'Neoplasm/cancer',
      uuid: 'c4e8d03c-f09b-48d1-8d93-7d84d463f865',
      name: 'Neoplasm/cancer',
    },
    {
      display: 'Infectious disease',
      uuid: 'b7c1c30f-5b9e-4a3d-b943-7f4b3f740e6c',
      name: 'Infectious disease',
    },
    {
      display: 'Other',
      uuid: freeTextFieldConceptUuid,
      name: 'Other',
    },
  ];

  beforeEach(() => {
    mockUseCausesOfDeath.mockReturnValue({
      causesOfDeath: codedCausesOfDeath,
      isLoading: false,
      isValidating: false,
    });

    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(esmPatientChartSchema),
      freeTextFieldConceptUuid,
    });
  });

  afterAll(() => {
    vi.restoreAllMocks();
  });

  it('renders the cause of death form', () => {
    render(<MarkPatientDeceasedForm {...defaultProps} />);

    expect(screen.getByRole('img', { name: /warning/i })).toBeInTheDocument();
    expect(
      screen.getByText(/marking the patient as deceased updates this patient's death information/i),
    ).toBeInTheDocument();
    const causes = screen.getAllByText(/cause of death/i);
    expect(causes.length).toBeGreaterThan(0);
    expect(causes[0]).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toBeInTheDocument();
    expect(screen.getByLabelText(/date/i)).toBeInTheDocument();

    codedCausesOfDeath.forEach((codedCauseOfDeath) => {
      expect(screen.getByRole('radio', { name: codedCauseOfDeath.display })).toBeInTheDocument();
    });
    expect(screen.getByRole('button', { name: /discard/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /save and close/i })).toBeInTheDocument();
  });

  it('searches through the list when the user types in the search input', async () => {
    const user = userEvent.setup();

    render(<MarkPatientDeceasedForm {...defaultProps} />);

    const searchInput = screen.getByRole('searchbox');

    await user.type(searchInput, 'totally random text');
    expect(screen.getByText(/no matching coded causes of death/i));

    await user.clear(searchInput);
    await user.type(searchInput, 'traumatic injury');

    expect(screen.getByRole('radio', { name: 'Traumatic injury' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(1);
  });

  it('lists the best search match first', async () => {
    const user = userEvent.setup();

    render(<MarkPatientDeceasedForm {...defaultProps} />);

    await user.type(screen.getByRole('searchbox'), 'in');

    expect(screen.getAllByRole('radio').map((radio) => radio.getAttribute('value'))).toEqual([
      'b7c1c30f-5b9e-4a3d-b943-7f4b3f740e6c', // Infectious disease
      '8b64f45e-1d5f-4894-b77c-4e1d840e2c99', // Traumatic injury
    ]);
  });

  it('selecting "Other" as the cause of death requires the user to enter a non-coded cause of death', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();

    render(<MarkPatientDeceasedForm {...defaultProps} />);

    const submitButton = screen.getByRole('button', { name: /save and close/i });

    await user.click(screen.getByRole('radio', { name: 'Other' }));
    expect(screen.getByRole('textbox', { name: /non-coded cause of death/i })).toBeInTheDocument();

    await user.click(submitButton);

    expect(screen.getByText(/please enter the non-coded cause of death/i)).toBeInTheDocument();

    await user.type(screen.getByRole('textbox', { name: /non\-coded cause of death/i }), 'Septicemia');
    await user.click(submitButton);

    expect(markPatientDeceased).toHaveBeenCalledWith(
      expect.any(Date),
      '8673ee4f-e2ab-4077-ba55-4980f408773e', // causeOfDeathUuid
      freeTextFieldConceptUuid, // otherCauseOfDeathConceptUuid
      'Septicemia', // otherCauseOfDeath
    );
    consoleError.mockRestore();
  });

  it('submits the form with a coded cause of death', async () => {
    const user = userEvent.setup();

    render(<MarkPatientDeceasedForm {...defaultProps} />);

    const submitButton = screen.getByRole('button', { name: /save and close/i });
    const traumaticInjuryRadio = screen.getByRole('radio', { name: 'Traumatic injury' });

    await user.click(traumaticInjuryRadio);
    await user.click(submitButton);

    expect(markPatientDeceased).toHaveBeenCalledWith(
      expect.any(Date),
      '8673ee4f-e2ab-4077-ba55-4980f408773e',
      '8b64f45e-1d5f-4894-b77c-4e1d840e2c99', // causeOfDeathUuid for Traumatic injury,
      '',
    );
    expect(mockShowSnackbar).toHaveBeenCalledWith({
      title: 'Patient marked deceased successfully',
    });
  });

  it('accepts a death date on the day of birth in timezones ahead of UTC', async () => {
    // Date-only strings like "1972-04-04" are parsed by `new Date()` as UTC midnight, which is after local midnight
    // anywhere ahead of UTC. The suite runs in UTC, so switch zones to exercise that case.
    const originalTz = process.env.TZ;
    process.env.TZ = 'Africa/Nairobi';

    try {
      const user = userEvent.setup();

      render(<MarkPatientDeceasedForm {...defaultProps} />);

      await user.click(screen.getByRole('radio', { name: 'Traumatic injury' }));
      fireEvent.change(screen.getByLabelText(/^date$/i), { target: { value: mockPatient.birthDate } });
      await user.click(screen.getByRole('button', { name: /save and close/i }));

      expect(screen.queryByText(/death date cannot be before the date of birth/i)).not.toBeInTheDocument();
      expect(markPatientDeceased).toHaveBeenCalledWith(
        new Date(1972, 3, 4),
        mockPatient.id,
        '8b64f45e-1d5f-4894-b77c-4e1d840e2c99',
        '',
      );
    } finally {
      process.env.TZ = originalTz;
    }
  });

  it('renders an error message when saving the cause of death fails', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();
    const mockError = new Error('API Error');

    mockMarkPatientDeceased.mockRejectedValueOnce(mockError);

    render(<MarkPatientDeceasedForm {...defaultProps} />);

    const submitButton = screen.getByRole('button', { name: /save and close/i });
    const traumaticInjuryRadio = screen.getByRole('radio', { name: 'Traumatic injury' });

    await user.click(traumaticInjuryRadio);
    await user.click(submitButton);

    expect(mockShowSnackbar).toHaveBeenCalledWith({
      isLowContrast: false,
      kind: 'error',
      subtitle: mockError.message,
      title: 'Error marking patient deceased',
    });
    consoleError.mockRestore();
  });

  it('clicking the discard button closes the workspace', async () => {
    const user = userEvent.setup();

    render(<MarkPatientDeceasedForm {...defaultProps} />);

    const discardButton = screen.getByRole('button', { name: /discard/i });
    await user.click(discardButton);

    expect(mockCloseWorkspace).toHaveBeenCalledTimes(1);
  });
});
