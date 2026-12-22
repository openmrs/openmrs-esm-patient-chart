/**
 * @vitest-environment jsdom
 *
 * happy-dom's `Date` instances do not satisfy `instanceof Date` against
 * the host realm's `Date` constructor, which breaks `expect.objectContaining`
 * matchers on payloads built with `new Date()` in production code.
 */
import React from 'react';
import dayjs from 'dayjs';
import { vi, describe, it, expect } from 'vitest';
import userEvent from '@testing-library/user-event';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  type FetchResponse,
  showSnackbar,
  useLocations,
  useConfig,
  getDefaultsFromConfigSchema,
} from '@openmrs/esm-framework';
import { mockCareProgramsResponse, mockEnrolledProgramsResponse, mockLocationsResponse } from '__mocks__';
import { mockPatient } from 'tools';
import {
  createProgramEnrollment,
  updateProgramEnrollment,
  useAvailablePrograms,
  useEnrollments,
} from './programs.resource';
import ProgramsForm, { type ProgramsFormProps } from './programs-form.workspace';
import { type ConfigObject, configSchema } from '../config-schema';
import { type PatientWorkspace2DefinitionProps } from '@openmrs/esm-patient-common-lib';

const mockUseAvailablePrograms = vi.mocked(useAvailablePrograms);
const mockUseEnrollments = vi.mocked(useEnrollments);
const mockCreateProgramEnrollment = vi.mocked(createProgramEnrollment);
const mockUpdateProgramEnrollment = vi.mocked(updateProgramEnrollment);
const mockShowSnackbar = vi.mocked(showSnackbar);
const mockUseLocations = vi.mocked(useLocations);
const mockCloseWorkspace = vi.fn();
const mockUseConfig = vi.mocked(useConfig<ConfigObject>);

const testProps: PatientWorkspace2DefinitionProps<ProgramsFormProps, {}> = {
  closeWorkspace: mockCloseWorkspace,
  groupProps: {
    showPatientBanner: 'tabletOnly',
    patientUuid: mockPatient.id,
    patient: mockPatient,
    activeVisit: null,
  },
  workspaceName: '',
  launchChildWorkspace: vi.fn(),
  workspaceProps: {},
  windowProps: {},
  windowName: '',
  isRootWorkspace: false,
  showActionMenu: true,
};

vi.mock('./programs.resource', () => ({
  createProgramEnrollment: vi.fn(),
  updateProgramEnrollment: vi.fn(),
  useAvailablePrograms: vi.fn(),
  useEnrollments: vi.fn(),
  findLastState: vi.fn(),
}));

mockUseLocations.mockReturnValue(mockLocationsResponse);

mockUseAvailablePrograms.mockReturnValue({
  data: mockCareProgramsResponse,
  eligiblePrograms: [],
  error: null,
  isLoading: false,
});

mockUseEnrollments.mockReturnValue({
  data: mockEnrolledProgramsResponse,
  error: null,
  isLoading: false,
  isValidating: false,
  activeEnrollments: [],
  mutateEnrollments: vi.fn(),
});

mockCreateProgramEnrollment.mockResolvedValue({
  status: 201,
  statusText: 'Created',
} as unknown as FetchResponse);

describe('ProgramsForm', () => {
  it('renders a success toast notification upon successfully recording a program enrollment', async () => {
    const user = userEvent.setup();

    const oncologyScreeningProgramUuid = '11b129ca-a5e7-4025-84bf-b92a173e20de';
    const mockLocation = {
      uuid: 'uuid_2',
      name: 'location_2',
    };

    renderProgramsForm();

    const programNameInput = screen.getByRole('combobox', { name: /program name/i });
    const enrollmentDateInput = screen.getByRole('textbox', { name: /date enrolled/i });
    const enrollmentLocationInput = screen.getByRole('radio', { name: mockLocation.name });
    const enrollButton = screen.getByRole('button', { name: /save and close/i });

    await user.click(enrollButton);
    expect(screen.getByText(/program is required/i)).toBeInTheDocument();

    fireEvent.change(enrollmentDateInput, { target: { value: '2020-05-05' } });
    await user.selectOptions(programNameInput, [oncologyScreeningProgramUuid]);
    await user.click(enrollmentLocationInput);
    expect(screen.getByRole('radio', { name: mockLocation.name })).toBeInTheDocument();

    await user.click(enrollButton);

    expect(mockCreateProgramEnrollment).toHaveBeenCalledTimes(1);
    expect(mockCreateProgramEnrollment).toHaveBeenCalledWith(
      expect.objectContaining({
        dateCompleted: null,
        location: mockLocation.uuid,
        patient: mockPatient.id,
        program: oncologyScreeningProgramUuid,
        dateEnrolled: expect.stringMatching(/^2020-05-05/),
      }),
      new AbortController(),
    );

    expect(mockCloseWorkspace).toHaveBeenCalledTimes(1);
    expect(mockShowSnackbar).toHaveBeenCalledTimes(1);
    expect(mockShowSnackbar).toHaveBeenCalledWith({
      subtitle: 'It is now visible in the Programs table',
      kind: 'success',
      title: 'Program enrollment saved',
    });
  });

  it('updates a program enrollment', async () => {
    const user = userEvent.setup();

    renderProgramsForm(mockEnrolledProgramsResponse[0].uuid);
    expect(screen.getByText('Edit program enrollment')).toBeInTheDocument();

    const enrollButton = screen.getByRole('button', { name: /save and close/i });

    const completionDateInput = screen.getByRole('textbox', { name: /date completed/i });

    mockUpdateProgramEnrollment.mockResolvedValue({
      status: 200,
      statusText: 'OK',
    } as unknown as FetchResponse);

    await user.click(completionDateInput);
    await user.paste('2020-05-05');
    await user.tab();
    await user.click(enrollButton);

    expect(mockUpdateProgramEnrollment).toHaveBeenCalledTimes(1);
    expect(mockUpdateProgramEnrollment).toHaveBeenCalledWith(
      mockEnrolledProgramsResponse[0].uuid,
      expect.objectContaining({
        dateCompleted: expect.stringMatching(/^2020-05-05/),
        dateEnrolled: expect.stringMatching(/^2020-01-16/),
        location: mockEnrolledProgramsResponse[0].location.uuid,
        patient: mockPatient.id,
        program: mockEnrolledProgramsResponse[0].program.uuid,
      }),
      new AbortController(),
    );

    expect(mockShowSnackbar).toHaveBeenCalledWith(
      expect.objectContaining({
        subtitle: 'Changes to the program are now visible in the Programs table',
        kind: 'success',
        title: 'Program enrollment updated',
      }),
    );
  });

  it.each([
    {
      reason: 'a validation error on the enrollment',
      error: {
        message: 'Invalid Submission',
        globalErrors: [{ code: 'patient.dead', message: 'The patient has died' }],
        fieldErrors: {},
      },
      expected: 'The patient has died',
    },
    {
      reason: 'validation errors on several fields',
      error: {
        message: 'Invalid Submission',
        globalErrors: [],
        fieldErrors: {
          dateEnrolled: [{ code: 'error.date.future', message: 'Date enrolled cannot be in the future' }],
          location: [{ code: 'error.null', message: 'Location is required' }],
        },
      },
      expected: 'Date enrolled cannot be in the future, Location is required',
    },
    {
      reason: 'an exception outside validation',
      error: { message: '[Patient is already enrolled in this program]' },
      expected: 'Patient is already enrolled in this program',
    },
  ])('shows the reason the server gives when it refuses an enrollment for $reason', async ({ error, expected }) => {
    const user = userEvent.setup();
    mockCreateProgramEnrollment.mockRejectedValueOnce(
      Object.assign(new Error('Server responded with 400 () for url /openmrs/ws/rest/v1/programenrollment'), {
        responseBody: { error },
      }),
    );

    renderProgramsForm();

    fireEvent.change(screen.getByRole('textbox', { name: /date enrolled/i }), { target: { value: '2020-05-05' } });
    await user.selectOptions(screen.getByRole('combobox', { name: /program name/i }), [
      '11b129ca-a5e7-4025-84bf-b92a173e20de',
    ]);
    await user.click(screen.getByRole('radio', { name: 'location_2' }));
    await user.click(screen.getByRole('button', { name: /save and close/i }));

    expect(mockCloseWorkspace).not.toHaveBeenCalled();
    expect(mockShowSnackbar).toHaveBeenCalledWith({
      kind: 'error',
      title: 'Error saving program enrollment',
      subtitle: expected,
    });
  });

  it('does not submit the form when completion date is before enrollment date', async () => {
    const user = userEvent.setup();

    // mockEnrolledProgramsResponse[0] has dateEnrolled: '2020-01-16'
    renderProgramsForm(mockEnrolledProgramsResponse[0].uuid);

    const completionDateInput = screen.getByRole('textbox', { name: /date completed/i });
    const saveButton = screen.getByRole('button', { name: /save and close/i });

    await user.click(completionDateInput);
    await user.paste('2019-12-01');
    await user.tab();

    await user.click(saveButton);

    expect(screen.getByText(/completion date cannot be before the enrollment date/i)).toBeInTheDocument();
    expect(mockCreateProgramEnrollment).not.toHaveBeenCalled();
    expect(mockUpdateProgramEnrollment).not.toHaveBeenCalled();
  });

  it('submits the form when the completion date is on the same day as the enrollment date', async () => {
    const user = userEvent.setup();

    // In create mode the enrollment date defaults to `new Date()`, which carries a
    // time-of-day, while the date picker emits midnight. This guards that same-day
    // completion is allowed and saved rather than rejected as "before enrollment".
    const today = dayjs().format('YYYY-MM-DD');
    const oncologyScreeningProgramUuid = '11b129ca-a5e7-4025-84bf-b92a173e20de';

    renderProgramsForm();

    const programNameInput = screen.getByRole('combobox', { name: /program name/i });
    const completionDateInput = screen.getByRole('textbox', { name: /date completed/i });
    const saveButton = screen.getByRole('button', { name: /save and close/i });

    await user.selectOptions(programNameInput, [oncologyScreeningProgramUuid]);
    await user.click(completionDateInput);
    await user.paste(today);
    await user.tab();

    await user.click(saveButton);

    expect(mockCreateProgramEnrollment).toHaveBeenCalledTimes(1);
    expect(mockCreateProgramEnrollment).toHaveBeenCalledWith(
      expect.objectContaining({
        dateCompleted: expect.stringMatching(new RegExp(`^${today}`)),
        program: oncologyScreeningProgramUuid,
        patient: mockPatient.id,
      }),
      new AbortController(),
    );
  });

  it('preserves a stored completion time that falls later than the enrollment time on the same day', async () => {
    const user = userEvent.setup();

    // The backend only rejects completion strictly before enrollment, so a stored same-day
    // completion time later than the enrollment time is valid and must survive a resave
    // that only touches an unrelated field.
    const sameDayEnrollment = {
      ...mockEnrolledProgramsResponse[0],
      dateEnrolled: '2020-01-16T09:00:00.000+0000',
      dateCompleted: '2020-01-16T17:00:00.000+0000',
    };

    mockUseEnrollments.mockReturnValue({
      data: [sameDayEnrollment],
      error: null,
      isLoading: false,
      isValidating: false,
      activeEnrollments: [],
      mutateEnrollments: vi.fn(),
    });

    mockUpdateProgramEnrollment.mockResolvedValue({
      status: 200,
      statusText: 'OK',
    } as unknown as FetchResponse);

    renderProgramsForm(sameDayEnrollment.uuid);

    await user.click(screen.getByRole('radio', { name: 'location_2' }));
    await user.click(screen.getByRole('button', { name: /save and close/i }));

    expect(mockUpdateProgramEnrollment).toHaveBeenCalledTimes(1);
    expect(mockUpdateProgramEnrollment).toHaveBeenCalledWith(
      sameDayEnrollment.uuid,
      expect.objectContaining({
        dateCompleted: dayjs('2020-01-16T17:00:00.000+0000').format(),
      }),
      new AbortController(),
    );
  });

  it('renders the programs status field if the config property is set to true', async () => {
    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(configSchema),
      showProgramStatusField: true,
    });

    renderProgramsForm();

    expect(screen.getByLabelText(/program status/i)).toBeInTheDocument();
  });

  it('does not submit the status of a previously selected program after switching programs', async () => {
    const user = userEvent.setup();
    mockUseConfig.mockReturnValue({
      ...getDefaultsFromConfigSchema(configSchema),
      showProgramStatusField: true,
    });
    const buildProgram = (name: string, stateUuids: Array<string>) => ({
      ...mockCareProgramsResponse[0],
      uuid: `${name}-uuid`,
      display: name,
      allWorkflows: stateUuids.length
        ? [{ uuid: `${name}-workflow`, states: stateUuids.map((uuid) => ({ uuid, concept: { display: uuid } })) }]
        : [],
    });
    mockUseAvailablePrograms.mockReturnValue({
      data: [buildProgram('HIV Care', ['On ART']), buildProgram('Nutrition', [])] as unknown as ReturnType<
        typeof useAvailablePrograms
      >['data'],
      eligiblePrograms: [],
      error: null,
      isLoading: false,
    });

    renderProgramsForm();

    const programNameInput = screen.getByRole('combobox', { name: /program name/i });
    const programStatusInput = screen.getByRole('combobox', { name: /program status/i });

    await user.selectOptions(programNameInput, 'HIV Care');
    await user.selectOptions(programStatusInput, 'On ART');
    await user.selectOptions(programNameInput, 'Nutrition');
    expect(programStatusInput).toHaveDisplayValue(/choose a program status/i);

    await user.click(screen.getByRole('radio', { name: 'location_2' }));
    await user.click(screen.getByRole('button', { name: /save and close/i }));

    expect(mockCreateProgramEnrollment).toHaveBeenCalledWith(
      expect.objectContaining({ program: 'Nutrition-uuid', states: [] }),
      new AbortController(),
    );
  });
});

function renderProgramsForm(programEnrollmentUuidToEdit?: string) {
  const props = {
    ...testProps,
    workspaceProps: { programEnrollmentId: programEnrollmentUuidToEdit },
  };
  render(<ProgramsForm {...props} />);
}
