/**
 * @vitest-environment jsdom
 *
 * happy-dom's `Date` instances do not satisfy `instanceof Date` against
 * the host realm's `Date` constructor, which breaks `expect.objectContaining`
 * matchers on form payloads that production code builds with `new Date()`.
 */
import React from 'react';
import { vi, describe, it, expect, test, beforeEach, beforeAll, afterAll, type Mock } from 'vitest';
import dayjs from 'dayjs';
import userEvent from '@testing-library/user-event';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  getDefaultsFromConfigSchema,
  showSnackbar,
  toDateObjectStrict,
  toOmrsIsoString,
  useConfig,
  useSession,
} from '@openmrs/esm-framework';
import { type PatientWorkspace2DefinitionProps } from '@openmrs/esm-patient-common-lib';
import { configSchema, type ImmunizationConfigObject } from '../config-schema';
import { mockCurrentVisit, mockSessionDataResponse } from '__mocks__';
import { mockPatient } from 'tools';
import { savePatientImmunization } from './immunizations.resource';
import { FHIR_NEXT_DOSE_DATE_EXTENSION_URL } from './immunization-mapper';
import { useImmunizations } from '../hooks/useImmunizations';
import ImmunizationsForm, { type ImmunizationsFormProps } from './immunizations-form.workspace';

const mockCloseWorkspace = vi.fn();
const mockSavePatientImmunization = savePatientImmunization as Mock;
const mockUseConfig = vi.mocked<() => ImmunizationConfigObject>(useConfig);
const mockUseSession = vi.mocked(useSession);
const mockToOmrsIsoString = vi.mocked(toOmrsIsoString);
const mockToDateObjectStrict = vi.mocked(toDateObjectStrict);

vi.mock('../hooks/useImmunizations', () => ({
  useImmunizations: vi.fn(),
}));

const mockUseImmunizations = vi.mocked(useImmunizations);

vi.mock('../hooks/useImmunizationsConceptSet', () => ({
  useImmunizationsConceptSet: vi.fn(() => ({
    immunizationsConceptSet: {
      uuid: '984AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      display: 'Immunizations',
      answers: [
        {
          uuid: '886AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          display: 'Bacillus Calmette–Guérin vaccine',
        },
        {
          uuid: '783AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          display: 'Polio vaccination, oral',
        },
        {
          uuid: '781AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          display: 'Diphtheria tetanus and pertussis vaccination',
        },
        {
          uuid: '782AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          display: 'Hepatitis B vaccination',
        },
        {
          uuid: '5261AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          display: 'Hemophilus influenza B vaccine',
        },
      ],
    },
    isLoading: false,
  })),
}));

vi.mock('./immunizations.resource', () => ({
  savePatientImmunization: vi.fn(),
}));

const testProps: PatientWorkspace2DefinitionProps<ImmunizationsFormProps, {}> = {
  closeWorkspace: mockCloseWorkspace,
  groupProps: {
    showPatientBanner: 'tabletOnly',
    patientUuid: mockPatient.id,
    patient: mockPatient,
    activeVisit: mockCurrentVisit,
  },
  workspaceName: '',
  launchChildWorkspace: vi.fn(),
  workspaceProps: {},
  windowProps: {},
  windowName: '',
  isRootWorkspace: false,
  showActionMenu: true,
};

mockUseConfig.mockReturnValue({
  ...getDefaultsFromConfigSchema(configSchema),
  immunizationConceptSet: '984AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
  sequenceDefinitions: [
    {
      vaccineConceptUuid: '783AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      sequences: [
        { sequenceLabel: 'Dose-1', sequenceNumber: 1 },
        { sequenceLabel: 'Dose-2', sequenceNumber: 2 },
        { sequenceLabel: 'Dose-3', sequenceNumber: 3 },
        { sequenceLabel: 'Dose-4', sequenceNumber: 4 },
        { sequenceLabel: 'Booster-1', sequenceNumber: 11 },
        { sequenceLabel: 'Booster-2', sequenceNumber: 12 },
      ],
    },
  ],
});

mockUseSession.mockReturnValue(mockSessionDataResponse.data);

describe('Immunizations Form', () => {
  const isoFormat = 'YYYY-MM-DDTHH:mm:ss.SSSZZ';
  const mockVaccinationDate = new Date('2024-01-03');

  beforeEach(() => {
    mockToOmrsIsoString.mockReturnValue(mockVaccinationDate.toISOString());
    mockToDateObjectStrict.mockImplementation((dateString) => dayjs(dateString, isoFormat).toDate());
    mockUseImmunizations.mockReturnValue({
      data: [],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });
  });

  it('should render ImmunizationsForm component', async () => {
    render(<ImmunizationsForm {...testProps} />);

    await screen.findByLabelText(/vaccination date/i);

    expect(screen.getByRole('combobox', { name: /Immunization/i })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /note/i })).toBeInTheDocument();
    expect(screen.getByText(/Vaccine Batch Information/i)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Manufacturer/i })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Lot Number/i })).toBeInTheDocument();

    expect(screen.getByLabelText(/expiration date/i)).toBeInTheDocument();
  });

  it('should render dose field appropriately', async () => {
    function verifyDoseFieldType(type: 'sequence-coded' | 'number', shouldExist: boolean) {
      const field =
        type === 'sequence-coded'
          ? screen.queryByRole('combobox', { name: /Sequence/i })
          : screen.queryByRole('spinbutton', { name: /Dose number within series/i });
      if (shouldExist) {
        expect(field).toBeInTheDocument();
      } else {
        expect(field).not.toBeInTheDocument();
      }
    }
    render(<ImmunizationsForm {...testProps} />);

    verifyDoseFieldType('sequence-coded', false);
    verifyDoseFieldType('number', false);

    const vaccinesDropdown = screen.getByRole('combobox', { name: /Immunization/i });

    // select a vaccine without configured sequences
    await selectOption(vaccinesDropdown, 'Hepatitis B vaccination');

    verifyDoseFieldType('number', true);
    verifyDoseFieldType('sequence-coded', false);

    // select a vaccine with configured sequences
    await selectOption(vaccinesDropdown, 'Polio vaccination, oral');

    verifyDoseFieldType('number', false);
    verifyDoseFieldType('sequence-coded', true);
  });

  it('should save immunization data on submit', async () => {
    const user = userEvent.setup();

    render(<ImmunizationsForm {...testProps} />);

    const formValues = {
      vaccineUuid: '886AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      doseNumber: 1,
      manufacturer: 'Pfizer',
      note: 'Given as part of routine schedule.',
    };

    mockSavePatientImmunization.mockResolvedValue({
      status: 201,
      ok: true,
      data: {
        id: '24c3efb0-2583-4c80-a79e-1f75Ma03c0a1',
      },
    });

    // fill up the form
    const vaccineField = screen.getByRole('combobox', { name: /Immunization/i });
    await selectOption(vaccineField, 'Hepatitis B vaccination');
    const doseField = screen.getByRole('spinbutton', { name: /Dose number within series/i });
    await user.clear(doseField);
    await user.type(doseField, formValues.doseNumber.toString());
    const NoteField = screen.getByRole('textbox', { name: /note/i });
    await user.clear(NoteField);
    await user.type(NoteField, formValues.note);
    const manufacturer = screen.getByRole('textbox', { name: /Manufacturer/i });
    await user.type(manufacturer, formValues.manufacturer);
    const saveButton = screen.getByRole('button', { name: /Save/i });
    await user.click(saveButton);

    expect(mockSavePatientImmunization).toHaveBeenCalledTimes(1);
    expect(mockSavePatientImmunization).toHaveBeenCalledWith(
      expect.objectContaining({
        encounter: { reference: 'Encounter/17f512b4-d264-4113-a6fe-160cb38cb46e', type: 'Encounter' },
        expirationDate: undefined,
        extension: [],
        note: [{ text: formValues.note }],
        id: undefined,
        location: { reference: 'Location/b1a8b05e-3542-4037-bbd3-998ee9c40574', type: 'Location' },
        manufacturer: { display: 'Pfizer' },
        occurrenceDateTime: dayjs(new Date()).startOf('day').toDate().toISOString(),
        patient: { reference: 'Patient/8673ee4f-e2ab-4077-ba55-4980f408773e', type: 'Patient' },
        performer: [
          { actor: { reference: 'Practitioner/b1a8b05e-3542-4037-bbd3-998ee9c4057z', type: 'Practitioner' } },
        ],
        protocolApplied: [{ doseNumberPositiveInt: 1 }],
        resourceType: 'Immunization',
        status: 'completed',
        vaccineCode: { coding: [{ code: '782AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', display: 'Hepatitis B vaccination' }] },
      }),
      undefined,
      new AbortController(),
    );
    expect(showSnackbar).toHaveBeenCalledTimes(1);
    expect(showSnackbar).toHaveBeenCalledWith({
      isLowContrast: true,
      kind: 'success',
      title: 'Vaccination saved successfully',
    });
  });

  it('should support editing immunizations', async () => {
    const user = userEvent.setup();
    // setup and render the form
    const immunizationToEdit = {
      vaccineUuid: '886AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      immunizationId: '0a6ca2bb-a317-49d8-bd6b-dabb658840d2',
      vaccinationDate: new Date('2024-01-03').toISOString(),
      doseNumber: 2,
      expirationDate: new Date('2024-05-19').toISOString(),
      nextDoseDate: new Date('2024-01-03').toISOString(),
      note: 'Given as part of routine schedule.',
      lotNumber: 'A123456',
      manufacturer: 'Merck & Co., Inc.',
      visitId: 'ce589c9c-2f30-42ec-b289-a153f812ea5e',
    };
    mockSavePatientImmunization.mockResolvedValue({
      status: 201,
      ok: true,
      data: {
        id: immunizationToEdit.immunizationId,
      },
    });

    render(<ImmunizationsForm {...testProps} workspaceProps={{ initialImmunization: immunizationToEdit }} />);
    expect(await screen.findByText('Edit immunization')).toBeInTheDocument();

    const vaccinationDateField = screen.getByRole('textbox', { name: /vaccination date/i });
    const vaccineField = screen.getByRole('combobox', { name: /Immunization/i });
    const doseField = screen.getByRole('spinbutton', { name: /Dose number within series/i });
    const lotField = screen.getByRole('textbox', { name: /Lot number/i });
    const NoteField = screen.getByRole('textbox', { name: /note/i });
    const manufacturerField = screen.getByRole('textbox', { name: /Manufacturer/i });
    const expirationDateField = screen.getByRole('textbox', { name: /Expiration date/i });
    const saveButton = screen.getByRole('button', { name: /Save/i });

    // verify the form values
    expect(vaccinationDateField).toHaveDisplayValue(/03\/01\/2024/i);

    expect(vaccineField).toBeDisabled();
    expect(vaccineField).toHaveAttribute('title', 'Bacillus Calmette–Guérin vaccine');
    expect(doseField).toHaveValue(2);
    expect(lotField).toHaveValue('A123456');
    expect(manufacturerField).toHaveValue('Merck & Co., Inc.');
    expect(expirationDateField).toHaveValue('19/05/2024');

    // Check next dose date field
    const nextDoseDateField = screen.getByRole('textbox', { name: /Next dose date/i });
    expect(nextDoseDateField).toHaveValue('03/01/2024');

    // edit the form
    await user.clear(doseField);
    await user.type(doseField, '2');
    await user.click(saveButton);

    expect(mockSavePatientImmunization).toHaveBeenCalledTimes(1);
    expect(mockSavePatientImmunization).toHaveBeenCalledWith(
      expect.objectContaining({
        encounter: { reference: 'Encounter/ce589c9c-2f30-42ec-b289-a153f812ea5e', type: 'Encounter' },
        id: '0a6ca2bb-a317-49d8-bd6b-dabb658840d2',
        expirationDate: '2024-05-19',
        extension: [
          {
            url: FHIR_NEXT_DOSE_DATE_EXTENSION_URL,
            valueDateTime: dayjs(new Date('2024-01-03')).startOf('day').toDate().toISOString(),
          },
        ],
        note: [{ text: immunizationToEdit.note }],
        location: { reference: 'Location/b1a8b05e-3542-4037-bbd3-998ee9c40574', type: 'Location' },
        lotNumber: 'A123456',
        manufacturer: { display: 'Merck & Co., Inc.' },
        occurrenceDateTime: dayjs(new Date('2024-01-03')).startOf('day').toDate().toISOString(),
        patient: { reference: 'Patient/8673ee4f-e2ab-4077-ba55-4980f408773e', type: 'Patient' },
        performer: [
          { actor: { reference: 'Practitioner/b1a8b05e-3542-4037-bbd3-998ee9c4057z', type: 'Practitioner' } },
        ],
        protocolApplied: [{ doseNumberPositiveInt: 2 }],
        resourceType: 'Immunization',
        status: 'completed',
        vaccineCode: {
          coding: [{ code: '886AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', display: 'Bacillus Calmette–Guérin vaccine' }],
        },
      }),
      '0a6ca2bb-a317-49d8-bd6b-dabb658840d2',
      new AbortController(),
    );
    expect(showSnackbar).toHaveBeenCalledTimes(1);
    expect(showSnackbar).toHaveBeenCalledWith({
      isLowContrast: true,
      kind: 'success',
      title: 'Vaccination saved successfully',
    });
  });

  it('should keep dose number empty when editing a dose-less immunization record', async () => {
    const user = userEvent.setup();
    const immunizationToEdit = {
      vaccineUuid: '886AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      immunizationId: '0a6ca2bb-a317-49d8-bd6b-dabb658840d2',
      vaccinationDate: new Date('2024-01-03').toISOString(),
      doseNumber: undefined,
      expirationDate: null,
      lotNumber: null,
      nextDoseDate: null,
      manufacturer: null,
      note: 'Initial note.',
      visitId: 'ce589c9c-2f30-42ec-b289-a153f812ea5e',
    };
    mockSavePatientImmunization.mockResolvedValue({
      status: 201,
      ok: true,
      data: {
        id: immunizationToEdit.immunizationId,
      },
    });

    render(<ImmunizationsForm {...testProps} workspaceProps={{ initialImmunization: immunizationToEdit }} />);
    expect(await screen.findByText('Edit immunization')).toBeInTheDocument();

    const doseField = screen.getByRole('spinbutton', { name: /Dose number within series/i });
    const noteField = screen.getByRole('textbox', { name: /note/i });
    const saveButton = screen.getByRole('button', { name: /Save/i });

    expect(doseField).toHaveValue(null);

    await user.clear(noteField);
    await user.type(noteField, 'Updated note.');
    await user.click(saveButton);

    expect(mockSavePatientImmunization).not.toHaveBeenCalled();

    await user.type(doseField, '3');
    await user.click(saveButton);

    expect(mockSavePatientImmunization).toHaveBeenCalledTimes(1);
    const savedResource = mockSavePatientImmunization.mock.calls[0][0];
    expect(savedResource.note).toEqual([{ text: 'Updated note.' }]);
    expect(savedResource.protocolApplied).toEqual([{ doseNumberPositiveInt: 3 }]);
  });

  it('should save new immunization with expiration date in correct format', async () => {
    const user = userEvent.setup();

    // Pre-populate form with expiration date using the form subscription (same pattern as edit tests)
    const immunizationWithExpiration = {
      vaccineUuid: '782AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      vaccinationDate: new Date('2024-06-15').toISOString(),
      doseNumber: 1,
      expirationDate: new Date('2025-12-31').toISOString(),
      manufacturer: 'Pfizer',
      lotNumber: 'LOT123',
      note: '',
      nextDoseDate: null,
    };

    mockSavePatientImmunization.mockResolvedValue({
      status: 201,
      ok: true,
      data: {
        id: 'new-immunization-id',
      },
    });

    render(<ImmunizationsForm {...testProps} workspaceProps={{ initialImmunization: immunizationWithExpiration }} />);

    // Verify the form is populated
    const expirationDateField = screen.getByRole('textbox', { name: /Expiration date/i });
    expect(expirationDateField).toHaveValue('31/12/2025');

    // Submit without making changes
    const saveButton = screen.getByRole('button', { name: /Save/i });
    await user.click(saveButton);

    // Verify that expirationDate is formatted as YYYY-MM-DD without timezone
    expect(mockSavePatientImmunization).toHaveBeenCalledWith(
      expect.objectContaining({
        expirationDate: '2025-12-31', // Date-only format, not ISO string with time/timezone
        lotNumber: 'LOT123',
        manufacturer: { display: 'Pfizer' },
      }),
      undefined,
      expect.any(AbortController),
    );
  });

  it('should format expiration date as date-only string without timezone', async () => {
    const user = userEvent.setup();

    // Regression test for O3-4970:
    // Previously, expiration dates were converted to ISO strings with timezone (e.g., "2025-12-31T00:00:00.000Z"),
    // causing a one-day shift for users in timezones ahead of UTC. This test ensures dates are sent as
    // date-only strings (e.g., "2025-12-31") per FHIR date type specification, preventing timezone conversion.

    // Setup immunization with expiration date
    const immunizationWithExpiration = {
      vaccineUuid: '782AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      immunizationId: 'test-immunization-with-expiration',
      vaccinationDate: new Date('2024-12-25').toISOString(),
      doseNumber: 1,
      expirationDate: new Date('2025-12-31').toISOString(),
      manufacturer: 'Test Manufacturer',
      lotNumber: 'LOT123',
      note: 'Test note',
      nextDoseDate: null,
    };

    mockSavePatientImmunization.mockResolvedValue({
      status: 201,
      ok: true,
      data: {
        id: immunizationWithExpiration.immunizationId,
      },
    });

    render(<ImmunizationsForm {...testProps} workspaceProps={{ initialImmunization: immunizationWithExpiration }} />);

    // Verify the expiration date is displayed correctly
    const expirationDateField = screen.getByRole('textbox', { name: /Expiration date/i });
    expect(expirationDateField).toHaveValue('31/12/2025');

    // Submit the form without changes to verify the date format is preserved
    const saveButton = screen.getByRole('button', { name: /Save/i });
    await user.click(saveButton);

    // Verify that expirationDate is formatted as YYYY-MM-DD without timezone (not ISO string)
    expect(mockSavePatientImmunization).toHaveBeenCalledWith(
      expect.objectContaining({
        expirationDate: '2025-12-31', // Date-only format, not ISO string with time/timezone
      }),
      immunizationWithExpiration.immunizationId,
      expect.any(AbortController),
    );
  });

  it('should preserve date format when submitting immunization with different expiration date', async () => {
    const user = userEvent.setup();

    // Load existing immunization with a different expiration date
    const immunizationToEdit = {
      vaccineUuid: '782AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      immunizationId: 'existing-immunization-id',
      vaccinationDate: new Date('2024-06-15').toISOString(),
      doseNumber: 1,
      expirationDate: new Date('2026-06-15').toISOString(),
      manufacturer: 'Moderna',
      lotNumber: 'ABC123',
      note: 'Initial note',
      nextDoseDate: null,
    };

    mockSavePatientImmunization.mockResolvedValue({
      status: 201,
      ok: true,
      data: {
        id: immunizationToEdit.immunizationId,
      },
    });

    render(<ImmunizationsForm {...testProps} workspaceProps={{ initialImmunization: immunizationToEdit }} />);

    // Verify expiration date is displayed
    const expirationDateField = screen.getByRole('textbox', { name: /Expiration date/i });
    expect(expirationDateField).toHaveValue('15/06/2026');

    // Submit the form
    const saveButton = screen.getByRole('button', { name: /Save/i });
    await user.click(saveButton);

    // Verify the date is sent in correct format (YYYY-MM-DD, not ISO string)
    expect(mockSavePatientImmunization).toHaveBeenCalledWith(
      expect.objectContaining({
        expirationDate: '2026-06-15', // Date-only format, not ISO string with time/timezone
      }),
      immunizationToEdit.immunizationId,
      expect.any(AbortController),
    );
  });

  it('should warn (without blocking save) when a duplicate dose is entered for the same vaccine', async () => {
    const user = userEvent.setup();

    mockUseImmunizations.mockReturnValue({
      data: [
        {
          vaccineUuid: '782AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          vaccineName: 'Hepatitis B vaccination',
          existingDoses: [
            {
              immunizationObsUuid: 'existing-uuid',
              occurrenceDateTime: '2026-04-24T00:00:00.000Z',
              doseNumber: 1,
              note: [],
              visitUuid: 'visit-uuid',
              expirationDate: null,
              nextDoseDate: null,
              lotNumber: '',
              manufacturer: '',
            },
          ],
        },
      ],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    mockSavePatientImmunization.mockResolvedValue({
      status: 201,
      ok: true,
      data: { id: 'new-immunization-id' },
    });

    render(<ImmunizationsForm {...testProps} />);

    const vaccineField = screen.getByRole('combobox', { name: /Immunization/i });
    await selectOption(vaccineField, 'Hepatitis B vaccination');

    const doseField = screen.getByRole('spinbutton', { name: /Dose number within series/i });
    await user.clear(doseField);
    await user.type(doseField, '1');

    // Inline warning is shown on the form (not in a snackbar) once the duplicate is detected
    expect(screen.getByText(/Dose 1 has already been recorded for this vaccine/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Save/i }));

    // Save proceeds — the warning is non-blocking
    expect(mockSavePatientImmunization).toHaveBeenCalledTimes(1);
  });

  it('should allow re-saving when editing an existing immunization record', async () => {
    const user = userEvent.setup();

    mockUseImmunizations.mockReturnValue({
      data: [
        {
          vaccineUuid: '782AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          vaccineName: 'Hepatitis B vaccination',
          existingDoses: [
            {
              immunizationObsUuid: 'existing-uuid',
              occurrenceDateTime: '2026-04-24T00:00:00.000Z',
              doseNumber: 1,
              note: [],
              visitUuid: 'visit-uuid',
              expirationDate: null,
              nextDoseDate: null,
              lotNumber: '',
              manufacturer: '',
            },
          ],
        },
      ],
      isLoading: false,
      error: null,
      isValidating: false,
      mutate: vi.fn(),
    });

    mockSavePatientImmunization.mockResolvedValue({
      status: 201,
      ok: true,
      data: { id: 'existing-uuid' },
    });

    // Simulate editing the existing record — same UUID as existing dose
    const existingRecord = {
      immunizationId: 'existing-uuid',
      visitId: 'visit-uuid',
      vaccineUuid: '782AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      vaccinationDate: '2026-04-24',
      doseNumber: 1,
      note: '',
      expirationDate: null,
      nextDoseDate: null,
      lotNumber: '',
      manufacturer: '',
    };

    render(<ImmunizationsForm {...testProps} workspaceProps={{ initialImmunization: existingRecord }} />);

    await user.click(screen.getByRole('button', { name: /Save/i }));

    // Should NOT show duplicate error — we're editing the same record
    expect(screen.queryByText(/has already been recorded/i)).not.toBeInTheDocument();

    // Should allow save with the edit UUID
    expect(mockSavePatientImmunization).toHaveBeenCalledWith(
      expect.anything(),
      'existing-uuid',
      expect.any(AbortController),
    );
  });

  describe('Vaccination date boundaries', () => {
    const originalTimezone = process.env.TZ;

    beforeAll(() => {
      // The birth-date boundary bug only reproduces in timezones ahead of UTC
      process.env.TZ = 'Africa/Nairobi';
    });

    afterAll(() => {
      process.env.TZ = originalTimezone;
    });

    it("should accept a vaccination date that matches the patient's birth date", async () => {
      const user = userEvent.setup();
      render(<ImmunizationsForm {...testProps} />);

      mockSavePatientImmunization.mockResolvedValue({
        status: 201,
        ok: true,
        data: { id: 'new-immunization-id' },
      });

      const vaccinationDateField = screen.getByRole('textbox', { name: /vaccination date/i });
      fireEvent.change(vaccinationDateField, { target: { value: '1972-04-04' } }); // matches mockPatient.birthDate
      fireEvent.blur(vaccinationDateField);

      const vaccineField = screen.getByRole('combobox', { name: /Immunization/i });
      await selectOption(vaccineField, 'Hepatitis B vaccination');
      const doseField = screen.getByRole('spinbutton', { name: /Dose number within series/i });
      await user.clear(doseField);
      await user.type(doseField, '1');

      expect(screen.queryByText(/Vaccination date cannot precede birth date/i)).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /Save/i }));

      expect(mockSavePatientImmunization).toHaveBeenCalledTimes(1);
    });

    it("should reject a vaccination date one day before the patient's birth date", async () => {
      const user = userEvent.setup();
      render(<ImmunizationsForm {...testProps} />);

      const vaccinationDateField = screen.getByRole('textbox', { name: /vaccination date/i });
      fireEvent.change(vaccinationDateField, { target: { value: '1972-04-03' } }); // one day before birth date
      fireEvent.blur(vaccinationDateField);

      const vaccineField = screen.getByRole('combobox', { name: /Immunization/i });
      await selectOption(vaccineField, 'Hepatitis B vaccination');
      const doseField = screen.getByRole('spinbutton', { name: /Dose number within series/i });
      await user.clear(doseField);
      await user.type(doseField, '1');

      expect(screen.getByText(/Vaccination date cannot precede birth date/i)).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /Save/i }));

      expect(mockSavePatientImmunization).not.toHaveBeenCalled();
    });

    it('should reject a vaccination date in the future', async () => {
      const user = userEvent.setup();
      render(<ImmunizationsForm {...testProps} />);

      const vaccinationDateField = screen.getByRole('textbox', { name: /vaccination date/i });
      fireEvent.change(vaccinationDateField, { target: { value: '2099-01-01' } });
      fireEvent.blur(vaccinationDateField);

      const vaccineField = screen.getByRole('combobox', { name: /Immunization/i });
      await selectOption(vaccineField, 'Hepatitis B vaccination');
      const doseField = screen.getByRole('spinbutton', { name: /Dose number within series/i });
      await user.clear(doseField);
      await user.type(doseField, '1');

      expect(screen.getByText(/Vaccination date cannot be in the future/i)).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /Save/i }));

      expect(mockSavePatientImmunization).not.toHaveBeenCalled();
    });
  });

  it('opens a blank create form for another patient after an edit form closes', async () => {
    const user = userEvent.setup();

    const patientAImmunization = {
      vaccineUuid: '886AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      immunizationId: 'patient-a-imm-uuid',
      vaccinationDate: new Date('2024-01-03').toISOString(),
      doseNumber: 2,
      expirationDate: null,
      nextDoseDate: null,
      note: 'Patient A note',
      lotNumber: 'LOT-A',
      manufacturer: 'Manufacturer A',
      visitId: 'patient-a-visit-uuid',
    };

    const { unmount } = render(
      <ImmunizationsForm {...testProps} workspaceProps={{ initialImmunization: patientAImmunization }} />,
    );
    expect(screen.getByText('Edit immunization')).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /Lot number/i })).toHaveValue('LOT-A');
    unmount();

    mockSavePatientImmunization.mockResolvedValue({
      status: 201,
      ok: true,
      data: { id: 'patient-b-new-imm-uuid' },
    });

    const patientBProps: PatientWorkspace2DefinitionProps<ImmunizationsFormProps, {}> = {
      ...testProps,
      workspaceProps: {},
      groupProps: {
        ...testProps.groupProps,
        patientUuid: 'patient-b-uuid',
        patient: { ...mockPatient, id: 'patient-b-uuid' },
        activeVisit: { ...mockCurrentVisit, uuid: 'patient-b-visit-uuid' },
      },
    };

    render(<ImmunizationsForm {...patientBProps} />);

    expect(screen.getByRole('heading', { name: 'Immunization' })).toBeInTheDocument();
    expect(screen.queryByText('Edit immunization')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: /Immunization/i })).toBeEnabled();
    expect(screen.getByRole('textbox', { name: /Lot number/i })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: /Manufacturer/i })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: /note/i })).toHaveValue('');

    await selectOption(screen.getByRole('combobox', { name: /Immunization/i }), 'Hepatitis B vaccination');
    await user.click(screen.getByRole('button', { name: /Save/i }));

    expect(mockSavePatientImmunization).toHaveBeenCalledTimes(1);
    expect(mockSavePatientImmunization).toHaveBeenCalledWith(
      expect.objectContaining({
        id: undefined,
        patient: { reference: 'Patient/patient-b-uuid', type: 'Patient' },
        encounter: { reference: 'Encounter/patient-b-visit-uuid', type: 'Encounter' },
      }),
      undefined,
      expect.any(AbortController),
    );
  });
});

async function selectOption(dropdown: HTMLElement, optionLabel: string) {
  const user = userEvent.setup();
  await user.click(dropdown);
  await user.click(screen.getByText(optionLabel));
}
